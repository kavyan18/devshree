const { app, BrowserWindow, Tray, Menu, shell, ipcMain, screen, Notification, session } = require('electron');
const path = require('path');
const fs = require('fs');

const ADMIN_URL = 'https://devshreehardware.com/admin.html';
const STOREFRONT_URL = 'https://devshreehardware.com/';
const ALLOWED_ORIGIN = 'https://devshreehardware.com';

const ICON_PATH = path.join(__dirname, 'build', 'icon.ico');
const TRAY_ICON_PATH = path.join(__dirname, 'build', 'tray-icon.png');
const OFFLINE_PAGE = path.join(__dirname, 'offline.html');
const WINDOW_STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let hasShownTrayHint = false;

app.setAppUserModelId('com.devshreehardware.admin');

// Single-instance lock: launching again brings the existing window to focus
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function loadWindowState() {
  const defaults = { width: 1360, height: 840, isMaximized: false };
  try {
    const raw = fs.readFileSync(WINDOW_STATE_FILE(), 'utf8');
    const saved = JSON.parse(raw);
    if (typeof saved.width === 'number' && typeof saved.height === 'number') {
      const state = {
        width: Math.max(1024, saved.width),
        height: Math.max(640, saved.height),
        isMaximized: Boolean(saved.isMaximized)
      };
      if (typeof saved.x === 'number' && typeof saved.y === 'number') {
        const bounds = { x: saved.x, y: saved.y, width: state.width, height: state.height };
        const display = screen.getDisplayMatching(bounds);
        if (display && display.workArea) {
          const wa = display.workArea;
          const visible =
            bounds.x < wa.x + wa.width - 100 &&
            bounds.x + bounds.width > wa.x + 100 &&
            bounds.y < wa.y + wa.height - 60 &&
            bounds.y + bounds.height > wa.y + 40;
          if (visible) {
            state.x = saved.x;
            state.y = saved.y;
          }
        }
      }
      return state;
    }
  } catch (_) {
    // First launch or unreadable file; use defaults
  }
  return defaults;
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    fs.mkdirSync(path.dirname(WINDOW_STATE_FILE()), { recursive: true });
    fs.writeFileSync(
      WINDOW_STATE_FILE(),
      JSON.stringify({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        isMaximized
      }),
      'utf8'
    );
  } catch (_) {
    // Ignore write failures
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:' || parsed.protocol === 'tel:';
  } catch (_) {
    return false;
  }
}

function isAllowedAdminUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'file:' && parsed.pathname.toLowerCase().endsWith('/offline.html')) {
      return true;
    }
    if (parsed.origin === ALLOWED_ORIGIN) {
      const p = parsed.pathname.toLowerCase();
      return p.includes('admin');
    }
    // Allow Supabase auth callbacks if ever used
    if (parsed.hostname.endsWith('.supabase.co')) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function loadAdminConsole() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.loadURL(ADMIN_URL).catch(() => {
    loadOfflinePage('Unable to reach Devshree Admin Console. Please check your internet connection.');
  });
}

function loadOfflinePage(reason) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.loadFile(OFFLINE_PAGE, {
    query: reason ? { reason: String(reason).slice(0, 220) } : {}
  });
}

function createMenuBar() {
  const template = [
    {
      label: 'Store',
      submenu: [
        { label: 'Reload Admin Console', accelerator: 'CmdOrCtrl+R', click: () => loadAdminConsole() },
        { label: 'Force Reload (Clear Cache)', accelerator: 'CmdOrCtrl+Shift+R', click: () => mainWindow?.webContents.reloadIgnoringCache() },
        { type: 'separator' },
        { label: 'Open Live Storefront', click: () => shell.openExternal(STOREFRONT_URL) },
        { type: 'separator' },
        {
          label: 'Quit Devshree Admin',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try {
    tray = new Tray(fs.existsSync(TRAY_ICON_PATH) ? TRAY_ICON_PATH : ICON_PATH);
    tray.setToolTip('Devshree Admin');
  } catch (err) {
    console.warn('Tray initialization skipped:', err.message);
    return;
  }

  const buildTrayMenu = () => {
    const loginItem = app.getLoginItemSettings();
    return Menu.buildFromTemplate([
      { label: 'Open Devshree Admin', click: () => showMainWindow() },
      {
        label: 'Reload',
        click: () => {
          showMainWindow();
          loadAdminConsole();
        }
      },
      { label: 'Open Live Storefront', click: () => shell.openExternal(STOREFRONT_URL) },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: Boolean(loginItem.openAtLogin),
        click: (menuItem) => {
          app.setLoginItemSettings({ openAtLogin: menuItem.checked });
          tray.setContextMenu(buildTrayMenu());
        }
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
  };

  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
}

function createMainWindow() {
  const winState = loadWindowState();

  mainWindow = new BrowserWindow({
    x: winState.x,
    y: winState.y,
    width: winState.width,
    height: winState.height,
    minWidth: 1024,
    minHeight: 640,
    title: 'Devshree Admin',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: '#F9FAFB',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });

  if (winState.isMaximized) {
    mainWindow.maximize();
  }

  // Allow desktop notifications only for the trusted Devshree Admin origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const reqUrl = webContents.getURL() || '';
    if (permission === 'notifications' && reqUrl.startsWith(ALLOWED_ORIGIN)) {
      return callback(true);
    }
    return callback(false);
  });

  // Append a harmless app identifier to the User-Agent
  const ua = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(`${ua} DevshreeAdminDesktop/${app.getVersion()}`);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Keep external links (storefront, WhatsApp, PDFs opened in browser) out of the admin window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('blob:') || url === 'about:blank') {
      return { action: 'allow' };
    }
    if (isAllowedAdminUrl(url)) {
      return { action: 'allow' };
    }
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedAdminUrl(url)) return;
    if (isSafeExternalUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Offline fallback for main-frame load errors
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    // Ignore aborted navigations (e.g. fast reload or redirect)
    if (errorCode === -3) return;
    loadOfflinePage(`${errorDescription || 'Network error'} (${errorCode})`);
  });

  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);

  mainWindow.on('close', (event) => {
    saveWindowState();
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
      if (!hasShownTrayHint && Notification.isSupported()) {
        hasShownTrayHint = true;
        try {
          new Notification({
            title: 'Devshree Admin is still running',
            body: 'Click the Devshree icon in the system tray to reopen, or right-click to Quit.',
            icon: fs.existsSync(TRAY_ICON_PATH) ? TRAY_ICON_PATH : undefined
          }).show();
        } catch (_) {}
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadAdminConsole();
}

// Minimal safe IPC handlers
ipcMain.handle('admin:retry', () => {
  loadAdminConsole();
  return true;
});

ipcMain.handle('admin:open-storefront', () => {
  shell.openExternal(STOREFRONT_URL);
  return true;
});

app.whenReady().then(() => {
  createMenuBar();
  createTray();
  createMainWindow();

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  saveWindowState();
});

app.on('window-all-closed', () => {
  if (isQuitting || process.platform !== 'darwin') {
    if (!tray || isQuitting) {
      app.quit();
    }
  }
});
