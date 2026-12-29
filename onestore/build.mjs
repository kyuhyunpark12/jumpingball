// Builds the ONE store web version of 점핑볼 from the Toss app project (../ait/project), so both stay the same game.
// Changes from the Toss build: no Toss SDK, no server (sample ranking), no ad or invite coin buttons,
// ONE store H5 SDK lifecycle (loading, pause, exit, back key). Output: ./dist
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// the project-files layout has the Toss project in ../ait/project, the git repository in ../ait
const src = fs.existsSync(path.join(here, '..', 'ait', 'project', 'index.html')) ? path.join(here, '..', 'ait', 'project') : path.join(here, '..', 'ait');
const out = path.join(here, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'game'), { recursive: true });

function must(s, from, to, what) {
  if (!s.includes(from)) throw new Error('build: could not find ' + what + ' — the Toss project changed, update build.mjs');
  return s.split(from).join(to);
}

// page
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
html = must(html, '<title>점핑볼 프로토타입</title>', '<title>점핑볼</title>', 'page title');
html = html.replace(/<meta name="claude:search"[^>]*>\n?/, '');
const cfg = { apiBase: '', adGroupId: '', inviteModuleId: '', inviteDailyMax: 5, appVersion: '0.9.5', devTools: false, platform: 'onestore' };
html = must(html, '<script type="module" src="/src/entry.js"></script>',
  '<script>window.JB_CONFIG=' + JSON.stringify(cfg) + ';</script>\n<script type="module" src="./onestore-entry.js"></script>', 'entry script');
fs.writeFileSync(path.join(out, 'index.html'), html);

// game scripts: same as the Toss build except one line each in net.js and main.js
for (const f of ['ttlog.js', 'core.js']) fs.copyFileSync(path.join(src, 'public', 'game', f), path.join(out, 'game', f));
// main.js runs inside one block, so its state isn't global: add one line before the block ends that hands the
// ONE store hooks what they need (screen, sound, save, menu functions). Game logic is untouched.
let main = fs.readFileSync(path.join(src, 'public', 'game', 'main.js'), 'utf8');
const tail = "if(hot&&hot.ready)hot.ready(boot);else boot((hot&&hot.data)||{});\n}";
main = must(main, tail, "window.JBGame={get scr(){return scr;},get ac(){return ac;},get save(){return save;},menu,resume,persist,closeAll,paused,releaseAll,play,openCoin,home};\n" + tail, 'main.js end');
fs.writeFileSync(path.join(out, 'game', 'main.js'), main);
let net = fs.readFileSync(path.join(src, 'public', 'game', 'net.js'), 'utf8');
net = must(net, "adOn:function(){return Toss.real?Toss.adOk():true;}", "adOn:function(){return Toss.real?Toss.adOk():CFG.platform!=='onestore';}", 'adOn');
net = must(net, "inviteOn:function(){return Toss.real?Toss.inviteOk():true;}", "inviteOn:function(){return Toss.real?Toss.inviteOk():CFG.platform!=='onestore';}", 'inviteOn');
fs.writeFileSync(path.join(out, 'game', 'net.js'), net);

fs.copyFileSync(path.join(here, 'src', 'onestore-hooks.js'), path.join(out, 'game', 'onestore-hooks.js'));
fs.copyFileSync(path.join(here, 'src', 'onestore-entry.js'), path.join(out, 'onestore-entry.js'));
fs.copyFileSync(path.join(here, 'src', '_headers'), path.join(out, '_headers'));
fs.writeFileSync(path.join(out, '404.html'), '<!doctype html><meta charset="utf-8"><title>점핑볼</title><p>페이지가 없어요.</p>');
console.log('built', out, fs.readdirSync(out), fs.readdirSync(path.join(out, 'game')));
