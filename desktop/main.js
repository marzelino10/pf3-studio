// Desktop shell: opens the same page as start.sh in its own window, with a menu and automatic updates.
import { app, BrowserWindow, Menu, dialog, protocol, session } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { startUpdates, checkNow } from './updates.js';

const ROOT = path.join(import.meta.dirname, '..'), PAGE = 'app://pf3/';
const TYPES = { 'index.html': 'text/html', 'app.js': 'text/javascript', 'core.js': 'text/javascript', 'match-model.js': 'text/javascript' }; // the only files the page can load
const smokeDir = process.argv.find(a => a.startsWith('--smoke='))?.slice(8); // used by the automatic test on GitHub
let win;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }]);

// The menu presses the page's own buttons, so both always do the same thing. "true" counts as a real click, which Open needs.
const press = id => () => win?.webContents.executeJavaScript(`document.getElementById('${id}').click()`, true);
const item = (label, id, accelerator) => ({ id, label, accelerator, click: press(id) });
const line = { type: 'separator' };
const about = () => dialog.showMessageBox(win, { type: 'info', title: 'About PF3 Studio', message: `PF3 Studio ${app.getVersion()}`, detail: 'Makes Canon picture styles from your photos.\nYour photos never leave this computer.\n\nNot affiliated with Canon.' });
const menu = Menu.buildFromTemplate([
  { label: '&File', submenu: [
    item('&Open…', 'open', 'CmdOrCtrl+O'), item('&Save Project…', 'project', 'CmdOrCtrl+S'), line,
    item('&Export Picture Style (.pf3)…', 'save', 'CmdOrCtrl+E'), line, { role: 'quit', label: 'E&xit' }] },
  { label: '&Edit', submenu: [                                            // the page handles these two shortcuts itself
    { ...item('&Undo', 'undo', 'CmdOrCtrl+Z'), registerAccelerator: false }, { ...item('&Redo', 'redo', 'CmdOrCtrl+Y'), registerAccelerator: false }, line,
    { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, line, item('Reset &All Settings', 'reset')] },
  { label: '&Style', submenu: [
    item('Match the &Look Photos', 'match', 'CmdOrCtrl+M'), item('Match the &Pairs', 'matchPairs', 'CmdOrCtrl+Shift+M'), line, item('Save to &My Styles', 'keep', 'CmdOrCtrl+D')] },
  { label: '&View', submenu: [
    item('Show or Hide &Warnings', 'warn', 'CmdOrCtrl+W'), line, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, line, { role: 'togglefullscreen' },
    ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }])] },
  { label: '&Help', submenu: [item('&Getting Started', 'help', 'F1'), line, { id: 'update', label: 'Check for &Updates…', click: () => checkNow() }, { id: 'about', label: '&About PF3 Studio', click: about }] },
]);

const KINDS = { '.pf3': 'Canon picture style', '.pf3project': 'PF3 Studio project' };
function onDownload(_, file) {                                            // asks where to save, then reports what really happened
  const name = file.getFilename(), ext = path.extname(name);
  if (smokeDir) file.setSavePath(path.join(smokeDir, name));
  else file.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: KINDS[ext] ?? 'File', extensions: [ext.slice(1)] }] });
  file.once('done', (_, state) => {
    if (state === 'completed' || !win) return;
    win.webContents.executeJavaScript("document.getElementById('msg').textContent = 'Not saved.'");
    if (state === 'interrupted') dialog.showMessageBox(win, { type: 'error', title: 'PF3 Studio', message: "The file couldn't be saved.", detail: 'Check that there is free space and that you can write to that folder, then try again.' });
  });
}

function open() {
  win = new BrowserWindow({ width: 1366, height: 860, minWidth: 900, minHeight: 620, show: false, backgroundColor: '#1a1a1a', title: 'PF3 Studio' });
  win.once('ready-to-show', () => win.show()); win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  return win.loadURL(PAGE);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    protocol.handle('app', async req => {
      const name = new URL(req.url).pathname.slice(1) || 'index.html';
      return Object.hasOwn(TYPES, name) ? new Response(await readFile(path.join(ROOT, name)), { headers: { 'content-type': TYPES[name] } }) : new Response('', { status: 404 });
    });
    session.defaultSession.setPermissionRequestHandler((_, __, answer) => answer(false));
    session.defaultSession.on('will-download', onDownload);
    Menu.setApplicationMenu(menu);
    await open();
    if (smokeDir) return (await import('./smoke.js')).smoke(win, menu, smokeDir);
    startUpdates(() => win);
  });
}
