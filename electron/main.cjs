const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const llm = require('./llm.cjs');
const aiStore = require('./ai-store.cjs');
const { createPhoneRelay } = require('./phone-relay.cjs');

// Set the runtime app name before any path is read. Electron uses it for the
// user-data folder, so this makes the folders match the docs:
// %APPDATA%\Facet\facet.env and %APPDATA%\Facet\facet-ai.json.
app.setName('Facet');

const isDev = process.argv.includes('--dev');
const aiSettingsFile = () => path.join(app.getPath('userData'), 'facet-ai.json');

/**
 * Earlier builds stored settings under %APPDATA%\facet-photo-studio. Copy a
 * file once to the new folder when the new file does not exist yet.
 */
function migrateLegacyUserData() {
  try {
    const legacy = path.join(app.getPath('appData'), 'facet-photo-studio');
    const current = app.getPath('userData');
    if (path.resolve(legacy) === path.resolve(current)) return;
    for (const name of ['facet.env', 'facet-ai.json']) {
      const from = path.join(legacy, name);
      const to = path.join(current, name);
      if (fsSync.existsSync(from) && !fsSync.existsSync(to)) {
        fsSync.mkdirSync(current, { recursive: true });
        fsSync.copyFileSync(from, to);
        try {
          fsSync.chmodSync(to, 0o600);
        } catch {
          // Not all file systems support chmod.
        }
      }
    }
  } catch {
    // Migration is optional and must never stop the editor.
  }
}

/**
 * Loads optional runtime settings from facet.env in the app's user-data folder.
 * Values already provided by the environment always win. No provider key is
 * ever bundled, logged, or sent to the renderer.
 */
function loadUserEnvFile() {
  try {
    const envFile = path.join(app.getPath('userData'), 'facet.env');
    if (!fsSync.existsSync(envFile)) return;
    const lines = fsSync.readFileSync(envFile, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      if (process.env[match[1]] !== undefined) continue;
      process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch {
    // A missing or unreadable optional env file must never stop the editor.
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#11120f',
    show: false,
    autoHideMenuBar: true,
    title: 'Facet — Photo Studio',
    icon: path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  if (isDev) {
    win.loadURL('http://127.0.0.1:3000');
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? 'http://127.0.0.1:3000' : 'file://';
    if (!url.startsWith(allowed)) event.preventDefault();
  });
}

ipcMain.handle('facet:save-image', async (event, data, suggestedName) => {
  const owner = BrowserWindow.fromWebContents(event.sender);
  const safeName = path.basename(String(suggestedName || 'facet-export.jpg'));
  const extension = path.extname(safeName).slice(1).toLowerCase();
  const filters =
    extension === 'png'
      ? [{ name: 'PNG image', extensions: ['png'] }]
      : extension === 'webp'
        ? [{ name: 'WebP image', extensions: ['webp'] }]
        : [{ name: 'JPEG image', extensions: ['jpg', 'jpeg'] }];

  const result = await dialog.showSaveDialog(owner, {
    title: 'Save edited photo',
    defaultPath: path.join(app.getPath('pictures'), safeName),
    filters,
  });

  if (result.canceled || !result.filePath) return { canceled: true };

  const buffer = Buffer.from(new Uint8Array(data));
  await fs.writeFile(result.filePath, buffer);
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('facet:ai-status', async () => {
  try {
    return await llm.getStatus(aiStore.resolveEnv(aiSettingsFile()));
  } catch {
    return {
      state: 'error',
      model: null,
      models: [],
      detail: 'The AI status check failed. Local editing still works.',
    };
  }
});

ipcMain.handle('facet:ai-edit', async (_event, payload) => {
  try {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, code: 'bad_request', error: 'The edit request is not valid.' };
    }
    const prompt = typeof payload.prompt === 'string' ? payload.prompt.slice(0, 600) : '';
    const current =
      payload.current && typeof payload.current === 'object' && !Array.isArray(payload.current)
        ? payload.current
        : {};
    const image = typeof payload.image === 'string' ? payload.image : '';
    return await llm.generateEdit(
      { prompt, current, image },
      aiStore.resolveEnv(aiSettingsFile()),
    );
  } catch {
    return {
      ok: false,
      code: 'provider_error',
      error: 'The AI request could not be finished. Local editing still works.',
    };
  }
});

ipcMain.handle('facet:ai-plan', async (_event, payload) => {
  try {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, code: 'bad_request', error: 'The AI request is not valid.' };
    }
    return await llm.planTool(payload, aiStore.resolveEnv(aiSettingsFile()));
  } catch {
    return {
      ok: false,
      code: 'provider_error',
      error: 'The AI request could not be finished. Local editing still works.',
    };
  }
});

ipcMain.handle('facet:ai-image', async (_event, payload) => {
  try {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, code: 'bad_request', error: 'The AI request is not valid.' };
    }
    return await llm.generateImage(payload, aiStore.resolveEnv(aiSettingsFile()));
  } catch {
    return {
      ok: false,
      code: 'provider_error',
      error: 'The AI image request could not be finished.',
    };
  }
});

ipcMain.handle('facet:ai-settings-get', async () => {
  return aiStore.publicSettings(aiSettingsFile());
});

ipcMain.handle('facet:ai-settings-save', async (_event, payload) => {
  try {
    return aiStore.saveSettings(aiSettingsFile(), payload);
  } catch {
    return { ok: false, code: 'write_failed', error: 'AI settings could not be saved on this PC.' };
  }
});

ipcMain.handle('facet:ai-settings-clear', async () => {
  try {
    return aiStore.clearSettings(aiSettingsFile());
  } catch {
    return { ok: false, code: 'clear_failed', error: 'Saved AI settings could not be cleared.' };
  }
});

/* ---------- Phone import relay (local network only) ---------- */

const phoneRelay = createPhoneRelay();
let phoneServer = null;
let phoneBaseUrl = '';

function lanAddress() {
  try {
    const interfaces = os.networkInterfaces();
    const candidates = [];
    for (const entries of Object.values(interfaces)) {
      for (const entry of entries || []) {
        if (entry.family !== 'IPv4' || entry.internal) continue;
        candidates.push(entry.address);
      }
    }
    return (
      candidates.find((address) => /^192\.168\./.test(address)) ||
      candidates.find((address) => /^10\./.test(address)) ||
      candidates.find((address) => /^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) ||
      candidates[0] ||
      '127.0.0.1'
    );
  } catch {
    return '127.0.0.1';
  }
}

function ensurePhoneServer() {
  if (phoneServer && phoneBaseUrl) return Promise.resolve(phoneBaseUrl);
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      void phoneRelay.handle(req, res, () => {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Not found');
      });
    });
    server.on('error', () => resolve(''));
    server.listen(0, '0.0.0.0', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      phoneServer = server;
      phoneBaseUrl = port ? `http://${lanAddress()}:${port}` : '';
      resolve(phoneBaseUrl);
    });
  });
}

ipcMain.handle('facet:phone-start', async () => {
  try {
    const base = await ensurePhoneServer();
    if (!base) return { ok: false, error: 'The local phone relay could not start.' };
    return phoneRelay.start(base);
  } catch {
    return { ok: false, error: 'The local phone relay could not start.' };
  }
});

ipcMain.handle('facet:phone-poll', async (_event, code) => {
  try {
    return phoneRelay.poll(code);
  } catch {
    return { ok: false, error: 'Could not read phone photos.' };
  }
});

ipcMain.handle('facet:phone-stop', async (_event, code) => {
  try {
    return phoneRelay.stop(code);
  } catch {
    return { ok: false };
  }
});

app.whenReady().then(() => {
  migrateLegacyUserData();
  loadUserEnvFile();
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  try {
    if (phoneServer) phoneServer.close();
  } catch {
    // Closing the relay is best effort.
  }
});
