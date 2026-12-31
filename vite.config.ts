import { createRequire } from 'node:module';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);
// Shared with the Electron main process. Settings come from the local store,
// with environment variables as the fallback.
const llm = require('./electron/llm.cjs');
const aiStore = require('./electron/ai-store.cjs');
const { createPhoneRelay } = require('./electron/phone-relay.cjs');
const aiSettingsFile = path.resolve(process.cwd(), '.facet-ai.json');

type Next = () => void;
type Middleware = (req: IncomingMessage, res: ServerResponse, next: Next) => void;
interface MiddlewareHost {
  use: (route: string, handler: Middleware) => void;
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage, limit = 16 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('invalid'));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error('invalid'));
      }
    });
    req.on('error', () => reject(new Error('invalid')));
  });
}

const STATUS_BY_CODE: Record<string, number> = {
  bad_request: 400,
  not_configured: 503,
  unreachable: 503,
  provider_error: 502,
  bad_response: 502,
  no_image_model: 422,
};

// Requests can carry downscaled photos for vision plans and image edits.
const PHOTO_BODY_LIMIT = 16 * 1024 * 1024;

function installAiRoutes(host: MiddlewareHost) {
  const phoneRelay = createPhoneRelay();
  const originForRequest = (req: IncomingMessage) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const socket = req.socket as unknown as { encrypted?: boolean };
    const proto = forwardedProto || (socket && socket.encrypted ? 'https' : 'http');
    const hostName = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost')
      .split(',')[0]
      .trim();
    return `${proto}://${hostName}`;
  };
  host.use('/', (req, res, next) => {
    const url = req.url || '';
    const route = url.split('?')[0];
    if (route === '/phone' || route.startsWith('/api/phone/')) {
      void phoneRelay.handle(req, res, next, originForRequest);
      return;
    }
    next();
  });

  host.use('/api/ai/settings', (req, res) => {
    if (req.method === 'GET') {
      sendJson(res, 200, aiStore.publicSettings(aiSettingsFile));
      return;
    }
    if (req.method === 'DELETE') {
      sendJson(res, 200, aiStore.clearSettings(aiSettingsFile));
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
      return;
    }
    void (async () => {
      try {
        const body = await readJsonBody(req);
        const result = aiStore.saveSettings(aiSettingsFile, body);
        sendJson(res, result.ok ? 200 : 400, result);
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'too_large';
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          error: tooLarge
            ? 'The request is too large.'
            : 'The settings request could not be read.',
        });
      }
    })();
  });

  host.use('/api/ai/status', (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }
    llm
      .getStatus(aiStore.resolveEnv(aiSettingsFile))
      .then((status: unknown) => sendJson(res, 200, status))
      .catch(() => sendJson(res, 500, { state: 'error', detail: 'The AI status check failed.' }));
  });

  host.use('/api/ai/edit', (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, code: 'bad_request', error: 'Method not allowed.' });
      return;
    }
    void (async () => {
      try {
        const body = await readJsonBody(req, PHOTO_BODY_LIMIT);
        const prompt = typeof body.prompt === 'string' ? body.prompt : '';
        const current =
          body.current && typeof body.current === 'object' && !Array.isArray(body.current)
            ? body.current
            : {};
        const image = typeof body.image === 'string' ? body.image : '';
        const result = await llm.generateEdit(
          { prompt, current, image },
          aiStore.resolveEnv(aiSettingsFile),
        );
        const status = result.ok ? 200 : STATUS_BY_CODE[String(result.code)] || 502;
        sendJson(res, status, result);
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'too_large';
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          code: 'bad_request',
          error: tooLarge
            ? 'The request is too large.'
            : 'The edit request could not be read. Send a JSON body with a prompt.',
        });
      }
    })();
  });

  const sendAiResult = (res: ServerResponse, result: { ok?: boolean; code?: string }) => {
    const status = result.ok ? 200 : STATUS_BY_CODE[String(result.code)] || 502;
    sendJson(res, status, result);
  };

  host.use('/api/ai/plan', (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, code: 'bad_request', error: 'Method not allowed.' });
      return;
    }
    void (async () => {
      try {
        const body = await readJsonBody(req, PHOTO_BODY_LIMIT);
        const result: { ok?: boolean; code?: string } = await llm.planTool(
          body,
          aiStore.resolveEnv(aiSettingsFile),
        );
        sendAiResult(res, result);
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'too_large';
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          code: 'bad_request',
          error: tooLarge
            ? 'The request is too large.'
            : 'The AI plan request could not be read.',
        });
      }
    })();
  });

  host.use('/api/ai/image', (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, code: 'bad_request', error: 'Method not allowed.' });
      return;
    }
    void (async () => {
      try {
        const body = await readJsonBody(req, PHOTO_BODY_LIMIT);
        const result: { ok?: boolean; code?: string } = await llm.generateImage(
          body,
          aiStore.resolveEnv(aiSettingsFile),
        );
        sendAiResult(res, result);
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'too_large';
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          code: 'bad_request',
          error: tooLarge
            ? 'The request is too large.'
            : 'The AI image request could not be read.',
        });
      }
    })();
  });
}

/**
 * Keeps the LLM key on the Vite server. The browser only talks to same-origin
 * /api/ai routes and never receives the key or the provider URL.
 */
function facetAiPlugin(): Plugin {
  return {
    name: 'facet-ai-bridge',
    configureServer(server) {
      installAiRoutes(server.middlewares as unknown as MiddlewareHost);
    },
    configurePreviewServer(server) {
      installAiRoutes(server.middlewares as unknown as MiddlewareHost);
    },
  };
}

// Relative base so the built renderer also loads from the Electron file:// URL.
export default defineConfig({
  base: './',
  plugins: [react(), facetAiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
