// Updates come from the GitHub releases of this project. They download quietly; the user only decides when to restart.
import { app, dialog } from 'electron';
import updater from 'electron-updater';
const { autoUpdater } = updater, HOURS = 4;
const unattended = process.argv.includes('--smoke-update');               // used by the automatic test on GitHub
let asked = false, ready = '', getWin = () => null;
const box = o => { const w = getWin(), all = { title: 'PF3 Studio', type: 'info', ...o }; return w ? dialog.showMessageBox(w, all) : dialog.showMessageBox(all); };

async function offerRestart() {
  const { response } = await box({ message: `PF3 Studio ${ready} is ready to install.`, detail: "Your settings and styles are kept. Photos you added will need adding again.\n\nIf you choose Later, it installs when you close the app.", buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1 });
  if (response === 0) autoUpdater.quitAndInstall(true, true);
}
autoUpdater.on('update-available', i => { if (asked) { asked = false; box({ message: `Version ${i.version} is available.`, detail: "It's downloading now. You can keep working, and we'll tell you when it's ready." }); } });
autoUpdater.on('update-not-available', () => { if (asked) { asked = false; box({ message: 'You have the latest version.', detail: `PF3 Studio ${app.getVersion()}` }); } });
autoUpdater.on('update-downloaded', i => { ready = i.version; if (unattended) autoUpdater.quitAndInstall(true, false); else offerRestart(); });
autoUpdater.on('error', e => { console.error('update check failed:', e.message); if (asked) { asked = false; box({ type: 'warning', message: "Couldn't check for updates.", detail: 'Check your internet connection and try again. The app works fine without it.' }); } });
const check = () => autoUpdater.checkForUpdates().catch(() => {});        // the error event above has already reported it

export function startUpdates(windowGetter) {
  getWin = windowGetter; if (!app.isPackaged) return;
  check(); setInterval(() => { if (!ready) check(); }, HOURS * 3600e3);
}
export function checkNow() {
  if (!app.isPackaged) return box({ message: 'Updates only work in the installed app.' });
  if (ready) return offerRestart();
  asked = true; check();
}
