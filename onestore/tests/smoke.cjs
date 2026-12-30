// Smoke test of the ONE store build in jsdom with a fake ONE store H5 SDK. Needs jsdom and @napi-rs/canvas. Run: node tests/smoke.cjs dist
const tryReq=(...ps)=>{for(const p of ps){try{return require(p);}catch(e){}}throw new Error('missing '+ps[0]);};
const fs=require('fs'),path=require('path');
const {JSDOM,VirtualConsole}=tryReq('/home/user/rt/node_modules/jsdom','jsdom');
const {createCanvas}=tryReq('/opt/node-tools/node_modules/@napi-rs/canvas','/home/user/rt/node_modules/@napi-rs/canvas','@napi-rs/canvas');
const DIST=path.resolve(process.argv[2]);
function page(withSdk,store){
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
      const m=new Map(Object.entries(store||{}));Object.defineProperty(w,'localStorage',{configurable:true,value:{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear(),key:i=>[...m.keys()][i]||null,get length(){return m.size}}});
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
/* lives: stages 1-4 are free; from 5 a miss costs one; at 0 the popup waits and goes back in once one comes back */
async function lives(w){
  const G=()=>w.JBGame,L=()=>G().save.life,shownId=id=>w.document.getElementById(id).classList.contains('show');
  const until=async(f,ms)=>{const t0=Date.now();while(Date.now()-t0<(ms||3000)){if(f())return true;await sleep(30);}return false;};
  async function die(){const s=G().st;s.started=true;s.vx=0;s.vy=50;s.y=s.H+3;await until(()=>G().st!==s||shownId('nolife'),3000);}
  const g=G();g.save.best={0:9,1:9,2:9,3:9};g.save.life={n:3,t:Date.now(),u:(L().u||0)+1};g.persist();
  ok(w.document.getElementById('howLife').textContent.indexOf('5분')>=0,'help line says 5 minutes');
  G().play(0);await sleep(100);await die();
  ok(L().n===3,'stage 1: a miss costs no life ('+L().n+')');
  G().play(4);await sleep(100);ok(G().scr==='game'&&G().cur===4,'stage 5 starts with lives, nothing spent');
  ok(L().n===3,'starting a stage costs nothing');
  ok(!w.document.getElementById('iLifeW').hidden&&w.document.getElementById('iLife').textContent==='3','HUD shows 3 lives');
  G().manualRetry();await sleep(50);ok(L().n===3,'retry before moving is free');
  G().st.started=true;await sleep(80);ok(G().save.att&&G().save.att.s===5,'attempt marked once the ball moves');
  G().manualRetry();await sleep(50);ok(L().n===2&&!G().save.att,'retry after moving costs one (2 left)');
  ok(L().t>Date.now()-2000,'refill clock starts when the first life goes');
  await die();ok(L().n===1&&G().scr==='game'&&!G().st.dead,'death costs one, next attempt starts (1 left)');
  await die();ok(L().n===0&&shownId('nolife'),'last death: no-life popup');
  ok(w.document.getElementById('nlN').textContent==='0/3'&&/다음 목숨 [45]:\d\d/.test(w.document.getElementById('nlNext').textContent),'popup shows 0/3 and the wait: '+w.document.getElementById('nlNext').textContent);
  G().manualRetry();await sleep(50);ok(shownId('nolife')&&G().st.dead,'R does nothing under the popup');
  w.__L.back();await sleep(50);ok(!shownId('nolife')&&G().scr==='menu','back on popup goes to the pause menu');
  G().resume();await sleep(50);ok(shownId('nolife'),'PLAY with no lives opens the popup again');
  L().t=Date.now()-5*60000-500;await until(()=>!shownId('nolife'),1500);
  ok(L().n===1&&!shownId('nolife')&&G().scr==='game'&&G().cur===4,'a life comes back: popup closes and stage 5 starts');
  G().st.started=true;await sleep(80);G().leaveStage();ok(L().n===0,'leaving a stage mid-attempt costs one');
  L().n=1;L().t=Date.now()-10*60000;G().lifeUI();ok(L().n===3,'two waits give two lives, up to 3: '+L().n);
  L().n=4;G().lifeUI();ok(L().n===4,'more than the most is left alone');
  L().n=1;L().t=Date.now()+3600000;G().lifeUI();ok(L().t<=Date.now(),'clock set back: wait starts again from now');
  G().play(-1);await sleep(100);ok(G().cur===-1&&!w.document.getElementById('iLifeW').hidden,"today's stage uses lives");
  G().home();
}
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
(async()=>{
  const A=page(true);await sleep(2500);const w=A.w;
  ok(A.errors.length===0,'no page errors '+A.errors.slice(0,3).join(' | '));
  ok(A.calls.slice(0,5).join(',')==='on:pause,on:resume,on:exit,back,init','listeners before init: '+A.calls.slice(0,5));
  const ps=A.calls.filter(c=>/^p\d+$/.test(c)).map(c=>+c.slice(1));
  ok(ps.length>2&&ps.every((v,i)=>i===0||v>=ps[i-1])&&ps[ps.length-1]===100,'progress rises to 100: '+ps);
  ok(A.calls[A.calls.length-1]==='start:object','startGameAsync last, after hooks loaded');
  ok(w.JBOneStore&&w.JBOneStore.ready===true,'SDK ready');
  const ev=s=>w.eval(s.replace(/\bscr\b(?!')/g,'JBGame.scr').replace(/^(play|resume|menu|openLife|home|manualRetry|leaveStage|lifeUI)\(/,'JBGame.$1('));
  ok(ev('JBNet.on')===false,'no server (sample ranking)');
  ok(ev('JBNet.Toss.adOk()')===false&&ev('typeof JBNet.Toss.invite')==='undefined','no ads, no invites');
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
  ev("openLife()");ok(!w.document.getElementById('ncAd')&&!w.document.getElementById('ncInv')&&!w.document.getElementById('invite'),'life popup: no ad / invite');
  ok(w.__L.back()===true&&!w.document.getElementById('nolife').classList.contains('show'),'back closes popup');
  ev("home()");ok(w.__L.back()===false,'back on home lets the app exit');
  // play a few seconds to be sure the loop runs
  ev("resume()");await sleep(600);ok(A.errors.length===0,'no errors after play '+A.errors.slice(0,2));
  await lives(w);
  ok(A.errors.length===0,'lives: no page errors '+A.errors.slice(0,2));
  w.close();
  // an attempt that was under way when the app closed costs a life on the next launch
  const C=page(true,{'tongtong-v2':JSON.stringify({best:{0:9,1:9,2:9,3:9},stars:{},daily:{},sound:false,life:{n:3,t:Date.now(),u:1},att:{s:5}})});await sleep(2500);
  ok(C.w.eval('JBGame.save.life.n')===2&&!C.w.eval('JBGame.save.att'),'closed mid-attempt: one life gone on launch');
  ok(C.errors.length===0,'relaunch: no errors '+C.errors.slice(0,2));
  C.w.close();
  const B=page(false);await sleep(2500);
  ok(B.errors.length===0,'no SDK: no errors '+B.errors.slice(0,2));
  ok(B.w.JBOneStore&&B.w.JBOneStore.ready===false&&typeof B.w.eval('JBGame.scr')==='string','no SDK: game still runs, screen '+B.w.eval('JBGame.scr'));
  ok(B.calls.length===0,'no SDK: no SDK calls');
  B.w.close();
  console.log(fail?fail+' failed':'all passed');process.exit(fail?1:0);
})();
