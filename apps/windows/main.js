// The Windows app: a window that runs the same files as the website, from inside the app, so it works offline.
const { app, BrowserWindow, dialog, Menu, net, protocol, session, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const FILES = path.join(__dirname, 'site'), HOME = 'app://local/dsynth/';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

// Hands out files from the site folder, and nothing outside it
function serve(request) {
  let name = decodeURIComponent(new URL(request.url).pathname);
  if (name.endsWith('/')) name += 'index.html';
  const file = path.normalize(path.join(FILES, name));
  if (!file.startsWith(FILES + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString()).catch(() => new Response('Not found', { status: 404 }));
}
const isOurs = (url) => { try { return new URL(url).protocol === 'app:'; } catch { return false; } };
const openOutside = (url) => { if (/^https:/.test(url)) shell.openExternal(url); };

function openWindow() {
  const window = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 560, backgroundColor: '#0c0d0f', title: 'Dsynth', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // Links to other websites open in the normal browser
  window.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (e, url) => { if (!isOurs(url)) { e.preventDefault(); openOutside(url); } });

  // Connecting the Dsynth kit: pick its USB port, or ask if there are several
  window.webContents.session.on('select-serial-port', (e, ports, contents, choose) => {
    e.preventDefault();
    if (ports.length < 2) return choose(ports[0]?.portId ?? '');
    const names = ports.map((p) => `${p.displayName || 'USB device'} (${p.portName})`);
    dialog.showMessageBox(window, { message: 'Which one is your Dsynth kit?', buttons: [...names, 'Cancel'], cancelId: names.length, noLink: true })
      .then(({ response }) => choose(ports[response]?.portId ?? ''));
  });
  window.loadURL(HOME);
}

app.whenReady().then(() => {
  protocol.handle('app', serve);
  const allowed = ['media', 'midi', 'midiSysex', 'serial', 'persistent-storage', 'fullscreen', 'clipboard-sanitized-write'];
  session.defaultSession.setPermissionRequestHandler((contents, permission, answer, details) => answer(allowed.includes(permission) && isOurs(details.requestingUrl ?? contents.getURL())));
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin) => allowed.includes(permission) && isOurs(origin));
  session.defaultSession.setDevicePermissionHandler(({ deviceType, origin }) => deviceType === 'serial' && isOurs(origin));
  Menu.setApplicationMenu(null);
  openWindow();
});
app.on('second-instance', () => { const [window] = BrowserWindow.getAllWindows(); if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
app.on('window-all-closed', () => app.quit());
