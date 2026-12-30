const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const llm = require('./llm.cjs');
const aiStore = require('./ai-store.cjs');

const isDev = process.argv.includes('--dev');
const aiSettingsFile = () => path.join(app.getPath('userData'), 'facet-ai.json');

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
    return await llm.generateEdit({ prompt, current }, aiStore.resolveEnv(aiSettingsFile()));
  } catch {
    return {
      ok: false,
      code: 'provider_error',
      error: 'The AI request could not be finished. Local editing still works.',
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

app.whenReady().then(() => {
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
