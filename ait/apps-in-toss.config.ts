import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // must be the app name registered in the Apps in Toss console (intoss://<appName>); placeholder until it's confirmed
  appName: 'jumpingball',
  // game category: the nav bar floats over the game with only Toss's own more and close buttons (top right is kept free in the HUD)
  navigationBar: { transparentBackground: true, theme: 'dark' },
  webView: { bounces: false, overScrollMode: 'never', allowsBackForwardNavigationGestures: false, mediaPlaybackRequiresUserAction: false, allowsInlineMediaPlayback: true },
  permissions: [{ name: 'clipboard', access: 'write' }],
  webBundleDir: 'dist',
});
