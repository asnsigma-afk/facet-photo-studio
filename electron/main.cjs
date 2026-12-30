const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const isDev = process.argv.includes('--dev');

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

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
