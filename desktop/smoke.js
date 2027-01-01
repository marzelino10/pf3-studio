// Runs inside the installed app on GitHub's Windows machine: PF3 Studio.exe --smoke=<folder>. Writes result.txt and screenshots there.
import { app } from 'electron';
import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
export async function smoke(win, menu, dir) {
  const log = [], js = c => win.webContents.executeJavaScript(c), wait = ms => new Promise(r => setTimeout(r, ms)); let code = 0;
  const ok = (v, what) => { log.push(`${v ? 'ok' : 'FAILED'} ${what}`); if (!v) code = 1; };
  const shot = async n => writeFile(path.join(dir, n + '.png'), (await win.webContents.capturePage()).toPNG());
  const choose = async id => { menu.getMenuItemById(id).click(); await wait(500); };
  win.webContents.on('console-message', e => { if (e.level === 'error') ok(false, 'console: ' + e.message); });
  try {
    await wait(1000); ok(await js("document.getElementById('welcome').open"), 'welcome shows on first start'); await shot('welcome');
    await js("document.querySelector('#welcome button').click()"); await js("document.querySelector('#styles button').click()"); await wait(500);
    const name = () => js("document.getElementById('name').value");
    ok(await name() === 'Teal Amber Film v3', 'style loads'); await choose('undo'); ok(await name() === 'My Style', 'menu: undo'); await choose('redo'); ok(await name() === 'Teal Amber Film v3', 'menu: redo');
    await choose('warn'); ok(await js("document.getElementById('warn').checked"), 'menu: warnings'); await choose('keep'); ok(await js("document.querySelectorAll('#styles li').length") === 2, 'menu: save to My styles'); await shot('main');
    await choose('save'); await choose('project'); await wait(1000);
    ok((await readFile(path.join(dir, 'Teal_Amber_Film_v3.pf3'))).length === 434511, 'menu: export .pf3'); ok(JSON.parse(await readFile(path.join(dir, 'Teal_Amber_Film_v3.pf3project'), 'utf8')).app === 'pf3-studio', 'menu: save project');
    await choose('help'); ok(await js("document.getElementById('welcome').open"), 'menu: getting started');
    win.webContents.removeAllListeners('console-message');              // the blocked request below logs an error on purpose
    ok(await js("fetch('https://example.com').then(() => false, () => true)"), 'page cannot reach the internet');
  } catch (e) { ok(false, e.stack); }
  log.push(`version ${app.getVersion()}`); await writeFile(path.join(dir, 'result.txt'), log.join('\n')); app.exit(code);
}
