const { contextBridge, ipcRenderer } = require('electron');

// Expose only minimal, non-privileged helpers to the renderer.
// No Node.js APIs, filesystem access, or secrets are exposed here.
contextBridge.exposeInMainWorld('devshreeDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  retryConnection: () => ipcRenderer.invoke('admin:retry'),
  openLiveStorefront: () => ipcRenderer.invoke('admin:open-storefront')
});
