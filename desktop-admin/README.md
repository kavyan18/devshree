# Devshree Admin — Windows Desktop App

Standalone Electron wrapper for the **Devshree Hardware** Admin Console.

- **Live Sync:** Loads `https://devshreehardware.com/admin.html` directly, so every product, price, stock, category, and order change syncs to the live website in **~0.5–3 seconds** via Supabase — no `.exe` rebuild required.
- **Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Zero `.env`, `GITHUB_TOKEN`, or `SUPABASE_SERVICE_ROLE_KEY` secrets are bundled inside the installer.
- **Desktop Features:**
  - Single-instance lock (reopening focuses the existing window)
  - System Tray icon (close button minimizes to tray; right-click to Reload, Open Live Storefront, toggle *Start with Windows*, or Quit)
  - Native desktop notification permission for the trusted Admin origin
  - Branded offline fallback screen (`offline.html`) with Retry button
  - Remembers window position and size across restarts

## Commands

Run from `desktop-admin/`:

```powershell
# Install dependencies (separate from the main website)
npm.cmd install

# Run locally in development
npm.cmd start

# Build Windows NSIS installer (.exe)
npm.cmd run build:win
```

Output installer is written to `desktop-admin/dist/Devshree-Admin-Setup-1.0.0.exe`.

## Before Handing to the Client

1. Deploy the latest GitHub commit (with public Admin buttons removed and all UI polish) on **Vercel**.
2. Run pending SQL migrations (`002`, `003`, `004`) in **Supabase Dashboard → SQL Editor**.
3. Replace any default admin password with a strong client password.
