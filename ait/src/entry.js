// Hands the Apps in Toss SDK to the game, then loads the game scripts in order (they expect globals, like the web prototype).
import * as SDK from '@apps-in-toss/web-framework';
import { JB_CONFIG } from './config.js';
window.AppsInTossSDK = SDK;
window.JB_CONFIG = JB_CONFIG;
const base = import.meta.env.BASE_URL || './';
(async () => {
for (const f of ['ttlog.js', 'net.js', 'core.js', 'main.js']) {
  await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = base + 'game/' + f; s.async = false; s.onload = ok; s.onerror = () => fail(new Error('load ' + f)); document.body.appendChild(s); });
}
})();
