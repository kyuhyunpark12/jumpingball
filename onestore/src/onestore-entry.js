// 점핑볼 ONE store web build: loads the ONE store H5 Game SDK first, then the same game scripts as the Toss build.
// Outside the ONE store app (a normal browser) the SDK can't start; the game still runs.
const SDK_URL = 'https://h5sdk.onestore.net/lib/v1.2.0/onestore-h5-sdk.min.js';
const FILES = ['ttlog.js', 'net.js', 'core.js', 'main.js', 'onestore-hooks.js'];
const H = () => window.JBHooks || {};

function load(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.async = false;
    s.onload = ok; s.onerror = () => fail(new Error('load ' + src));
    document.body.appendChild(s);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(() => r(null), ms));

(async () => {
  let sdk = null, ready = false;
  try {
    const m = await import(SDK_URL);
    sdk = m.createSDK();
    // listeners before initializeAsync, as the SDK guide asks
    sdk.on('pause', () => H().pause && H().pause());
    sdk.on('resume', (ev) => H().resume && H().resume(ev || {}));
    sdk.on('exit', () => H().save && H().save());
    sdk.onBackPressed(() => !!(H().back && H().back()));
    const info = await Promise.race([sdk.initializeAsync(), wait(8000)]);
    ready = !!info && !info.err;
    window.JBOneStoreInfo = info ? { locale: info.locale, ringerSilent: !!info.ringerSilent } : null;
  } catch (e) {
    sdk = null; ready = false;
  }
  window.JBOneStore = { ready };
  const step = (n) => { if (ready) try { sdk.setLoadingProgress(n); } catch (e) {} };
  step(10);
  for (let i = 0; i < FILES.length; i++) {
    await load('./game/' + FILES[i]);
    step(10 + Math.round(((i + 1) / FILES.length) * 85));
  }
  if (ready) {
    step(100);
    try { await sdk.startGameAsync(); } catch (e) {}
  }
})();
