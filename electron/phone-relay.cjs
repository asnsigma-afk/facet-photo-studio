'use strict';

/**
 * Local phone relay. Runs inside the Vite dev/preview server or the Electron
 * main process. A phone opens the relay URL on the same Wi-Fi, picks photos,
 * and the desktop app collects them through polling. No cloud account and no
 * third-party service are involved.
 */

const crypto = require('node:crypto');

const MAX_SESSIONS = 12;
const MAX_BODY_BYTES = 24 * 1024 * 1024;
const SESSION_TTL_MS = 30 * 60 * 1000;
const PHOTO_DATA_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i;

function makeCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

function uploadPage(code) {
  const safeCode = escapeHtml(code);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Send to Facet</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 18px 40px; background: #11120f; color: #f4efe5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { max-width: 460px; margin: 0 auto; }
  .mark { width: 34px; height: 34px; border-radius: 9px; background: #f2a65a; color: #1a130a; display: grid; place-items: center; font-weight: 800; font-size: 19px; }
  h1 { font-size: 27px; font-weight: 600; margin: 18px 0 6px; letter-spacing: -0.02em; }
  p { margin: 0 0 18px; color: #a9a499; font-size: 14px; line-height: 1.5; }
  .card { border: 1px solid #2d2e27; border-radius: 16px; background: #171812; padding: 16px; }
  .code { font-family: ui-monospace, Menlo, monospace; font-size: 12px; letter-spacing: 0.08em; color: #f2a65a; }
  input[type=file] { width: 100%; margin: 12px 0 14px; color: #f4efe5; font-size: 14px; }
  input[type=file]::file-selector-button { border: 1px solid #3a3b32; background: #22231c; color: #f4efe5; border-radius: 9px; padding: 9px 12px; font-size: 13px; margin-right: 10px; }
  button { width: 100%; padding: 13px 16px; border: 0; border-radius: 11px; background: #f2a65a; color: #1a130a; font-weight: 700; font-size: 15px; cursor: pointer; }
  button:disabled { opacity: 0.55; cursor: default; }
  #status { margin-top: 14px; min-height: 20px; font-size: 13px; color: #b9b4a8; line-height: 1.45; }
  #status.ok { color: #b9d6a6; }
  #status.err { color: #f0a58e; }
  .tip { margin-top: 18px; font-size: 12px; color: #77756b; }
</style>
</head>
<body>
<main>
  <div class="mark">F</div>
  <h1>Send to Facet</h1>
  <p>Pick one or more photos from this phone. They go straight to Facet on your computer over your local network.</p>
  <div class="card">
    <div class="code">LINK CODE ${safeCode}</div>
    <input id="files" type="file" accept="image/*" multiple>
    <button id="send" type="button">Send to Facet</button>
    <div id="status" role="status">No photo picked yet.</div>
  </div>
  <p class="tip">JPG, PNG, or WebP. Keep the Phone import window open on your computer. Photos are not uploaded to the internet.</p>
</main>
<script>
(function () {
  var code = ${JSON.stringify(code)};
  var input = document.getElementById('files');
  var button = document.getElementById('send');
  var status = document.getElementById('status');
  function setStatus(text, kind) {
    status.textContent = text;
    status.className = kind || '';
  }
  input.addEventListener('change', function () {
    var count = input.files ? input.files.length : 0;
    setStatus(count ? count + (count === 1 ? ' photo ready.' : ' photos ready.') + ' Tap Send.' : 'No photo picked yet.', '');
  });
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Could not read ' + file.name)); };
      reader.readAsDataURL(file);
    });
  }
  button.addEventListener('click', async function () {
    var files = input.files ? Array.prototype.slice.call(input.files) : [];
    if (!files.length) { setStatus('Pick a photo first.', 'err'); return; }
    button.disabled = true;
    var sent = 0;
    try {
      for (var i = 0; i < files.length; i += 1) {
        var file = files[i];
        setStatus('Sending ' + file.name + ' (' + (i + 1) + ' of ' + files.length + ')…', '');
        var data = await readFile(file);
        var response = await fetch('/api/phone/upload?code=' + encodeURIComponent(code), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: file.name, data: data })
        });
        var reply = await response.json().catch(function () { return null; });
        if (!response.ok || !reply || !reply.ok) {
          throw new Error((reply && reply.error) || 'The computer did not accept the photo.');
        }
        sent += 1;
      }
      input.value = '';
      setStatus('Sent ' + sent + (sent === 1 ? ' photo' : ' photos') + ' to Facet. You can pick more.', 'ok');
    } catch (error) {
      setStatus(error && error.message ? error.message : 'The photo could not be sent.', 'err');
    } finally {
      button.disabled = false;
    }
  });
})();
</script>
</body>
</html>`;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(new Error('invalid')));
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function createPhoneRelay() {
  const sessions = new Map();

  function cleanup() {
    const now = Date.now();
    for (const [code, session] of sessions) {
      if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(code);
    }
  }

  function start(origin) {
    cleanup();
    let code = makeCode();
    while (sessions.has(code)) code = makeCode();
    sessions.set(code, { createdAt: Date.now(), photos: [] });
    if (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      if (oldest !== undefined) sessions.delete(oldest);
    }
    const base = String(origin || '').replace(/\/+$/, '');
    return { ok: true, code, url: `${base}/phone?code=${code}` };
  }

  function poll(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    const session = sessions.get(code);
    if (!session) {
      return { ok: false, error: 'This phone link has ended. Open Phone import again.' };
    }
    return { ok: true, photos: session.photos.splice(0) };
  }

  function stop(rawCode) {
    sessions.delete(String(rawCode || '').trim().toUpperCase());
    return { ok: true };
  }

  async function handle(req, res, next, originForRequest) {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/phone') {
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.end('Method not allowed');
        return true;
      }
      const code = String(url.searchParams.get('code') || '').toUpperCase();
      if (!/^[A-F0-9]{4,12}$/.test(code) || !sessions.has(code)) {
        res.statusCode = 410;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="background:#11120f;color:#f4efe5;font-family:sans-serif;padding:32px"><h1>Link ended</h1><p>Open Phone import in Facet again to get a new address.</p></body>',
        );
        return true;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(uploadPage(code));
      return true;
    }

    if (pathname === '/api/phone/upload') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
        return true;
      }
      const code = String(url.searchParams.get('code') || '').trim().toUpperCase();
      const session = sessions.get(code);
      if (!session) {
        sendJson(res, 404, { ok: false, error: 'This phone link has ended. Open Phone import again.' });
        return true;
      }
      try {
        const raw = await readBody(req, MAX_BODY_BYTES);
        const body = JSON.parse(raw || '{}');
        const data = typeof body.data === 'string' ? body.data : '';
        const name =
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim().slice(0, 120)
            : 'Phone photo';
        if (!PHOTO_DATA_RE.test(data)) {
          sendJson(res, 400, { ok: false, error: 'Choose a JPG, PNG, or WebP photo.' });
          return true;
        }
        session.photos.push({ name, data });
        sendJson(res, 200, { ok: true });
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'too_large';
        sendJson(res, tooLarge ? 413 : 400, {
          ok: false,
          error: tooLarge ? 'That photo is too large. Use a photo under 15 MB.' : 'The photo could not be read.',
        });
      }
      return true;
    }

    if (pathname === '/api/phone/start') {
      if (req.method !== 'GET' && req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
        return true;
      }
      let origin = '';
      if (req.method === 'POST') {
        try {
          const body = JSON.parse((await readBody(req, 4096)) || '{}');
          const candidate = typeof body.origin === 'string' ? body.origin.trim() : '';
          if (/^https?:\/\/[^\s]+$/i.test(candidate)) origin = candidate;
        } catch {
          // Fall back to the request origin below.
        }
      }
      if (!origin && typeof originForRequest === 'function') origin = originForRequest(req);
      if (!origin) {
        sendJson(res, 400, { ok: false, error: 'The phone relay is not ready.' });
        return true;
      }
      sendJson(res, 200, start(origin));
      return true;
    }

    if (pathname === '/api/phone/poll') {
      if (req.method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
        return true;
      }
      sendJson(res, 200, poll(url.searchParams.get('code')));
      return true;
    }

    if (pathname === '/api/phone/stop') {
      if (req.method !== 'POST' && req.method !== 'DELETE') {
        sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
        return true;
      }
      sendJson(res, 200, stop(url.searchParams.get('code')));
      return true;
    }

    if (typeof next === 'function') next();
    return false;
  }

  return { start, poll, stop, handle };
}

module.exports = { createPhoneRelay };
