// Smoke test of the ONE store build in jsdom with a fake ONE store H5 SDK. Needs jsdom and @napi-rs/canvas. Run: node tests/smoke.cjs dist
const fs=require('fs'),path=require('path');
const {JSDOM,VirtualConsole}=require('/home/user/rt/node_modules/jsdom');
const {createCanvas}=require('/opt/node-tools/node_modules/@napi-rs/canvas');
const DIST=process.argv[2];
function page(withSdk){
  const calls=[],errors=[];
  let html=fs.readFileSync(path.join(DIST,'index.html'),'utf8');
  let entry=fs.readFileSync(path.join(DIST,'onestore-entry.js'),'utf8');
  entry=entry.replace('await import(SDK_URL)','await window.__sdkImport()');
  html=html.replace('<script type="module" src="./onestore-entry.js"></script>','<script>'+entry+'</script>');
  const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e.message||e)));
  const dom=new JSDOM(html,{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,url:'file://'+path.join(DIST,'index.html'),virtualConsole:vc,
    beforeParse(w){
      w.HTMLCanvasElement.prototype.getContext=function(){if(!this._c)this._c=createCanvas(this.width||300,this.height||150);return this._c.getContext('2d');};
      w.addEventListener('error',e=>errors.push(String(e.error&&e.error.stack||e.message)));
      const m=new Map();Object.defineProperty(w,'localStorage',{configurable:true,value:{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear(),key:i=>[...m.keys()][i]||null,get length(){return m.size}}});
      const L={};
      const sdk={on(n,f){calls.push('on:'+n);L[n]=f;},onBackPressed(f){calls.push('back');L.back=f;},
        initializeAsync(){calls.push('init');return Promise.resolve({playerId:'p',locale:'ko',ringerSilent:false,safeArea:{top:0,bottom:0,left:0,right:0}});},
        setLoadingProgress(n){calls.push('p'+n);},startGameAsync(){calls.push('start:'+(typeof w.JBHooks));return Promise.resolve();}};
      w.__L=L;
      w.__sdkImport=()=>withSdk?Promise.resolve({createSDK:()=>sdk}):Promise.reject(new Error('offline'));
    }});
  return {dom,w:dom.window,calls,errors};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
(async()=>{
  const A=page(true);await sleep(2500);const w=A.w;
  ok(A.errors.length===0,'no page errors '+A.errors.slice(0,3).join(' | '));
  ok(A.calls.slice(0,5).join(',')==='on:pause,on:resume,on:exit,back,init','listeners before init: '+A.calls.slice(0,5));
  const ps=A.calls.filter(c=>/^p\d+$/.test(c)).map(c=>+c.slice(1));
  ok(ps.length>2&&ps.every((v,i)=>i===0||v>=ps[i-1])&&ps[ps.length-1]===100,'progress rises to 100: '+ps);
  ok(A.calls[A.calls.length-1]==='start:object','startGameAsync last, after hooks loaded');
  ok(w.JBOneStore&&w.JBOneStore.ready===true,'SDK ready');
  const ev=s=>w.eval(s.replace(/\bscr\b(?!')/g,'JBGame.scr').replace(/^(play|resume|menu|openCoin|home)\(/,'JBGame.$1('));
  ok(ev('JBNet.on')===false,'no server (sample ranking)');
  ok(ev('JBNet.Toss.adOn()')===false&&ev('JBNet.Toss.inviteOn()')===false,'no ad / invite coin buttons');
  ok(ev('JBNet.cfg.devTools')===false,'dev buttons off');
  ok(w.document.title==='점핑볼','title');
  console.log('screen at boot:',ev('scr'));
  if(ev('scr')!=='game'){ev("play(0)");await sleep(200);}
  ok(ev('scr')==='game','in a stage');
  ok(w.__L.back()===true&&ev('scr')==='menu','back pauses stage');
  ok(w.__L.back()===true&&ev('scr')==='game','back again continues');
  w.__L.pause({reason:'background'});ok(ev('scr')==='menu','app pause puts stage behind menu');
  w.__L.resume({});ok(ev('scr')==='menu','stays paused after resume');
  ev("resume()");
  w.localStorage.removeItem('tongtong-v2');w.__L.exit();ok(!!w.localStorage.getItem('tongtong-v2'),'exit saves');
  ev("openCoin(true)");ok(w.document.getElementById('ncAd').hidden&&w.document.getElementById('ncInv').hidden,'coin popup: no ad/invite');
  ok(w.__L.back()===true&&!w.document.getElementById('nocoin').classList.contains('show'),'back closes popup');
  ev("home()");ok(w.__L.back()===false,'back on home lets the app exit');
  // play a few seconds to be sure the loop runs
  ev("resume()");await sleep(600);ok(A.errors.length===0,'no errors after play '+A.errors.slice(0,2));
  w.close();
  const B=page(false);await sleep(2500);
  ok(B.errors.length===0,'no SDK: no errors '+B.errors.slice(0,2));
  ok(B.w.JBOneStore&&B.w.JBOneStore.ready===false&&typeof B.w.eval('JBGame.scr')==='string','no SDK: game still runs, screen '+B.w.eval('JBGame.scr'));
  ok(B.calls.length===0,'no SDK: no SDK calls');
  B.w.close();
  console.log(fail?fail+' failed':'all passed');process.exit(fail?1:0);
})();
