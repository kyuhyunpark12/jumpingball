
{
const $=id=>document.getElementById(id);
const cv=$('cv'),g=cv.getContext('2d');
const K=TT.K,DT=1/240;
const RM=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
/* the day is Korea's date on every phone, so everyone gets the same daily map */
const today=(()=>{const k=new Date(Date.now()+9*3600000);return new Date(k.getUTCFullYear(),k.getUTCMonth(),k.getUTCDate());})();
const dKey=today.getFullYear()+'-'+(today.getMonth()+1)+'-'+today.getDate();
const dYmd=String(today.getFullYear())+String(today.getMonth()+1).padStart(2,'0')+String(today.getDate()).padStart(2,'0');
const dLabel=(today.getMonth()+1)+'월 '+today.getDate()+'일',dPx=String(today.getMonth()+1).padStart(2,'0')+'.'+String(today.getDate()).padStart(2,'0');

/* storage */
let save={best:{},stars:{},daily:{},sound:true,all:false};
try{
  const s=JSON.parse(localStorage.getItem('tongtong-v2')||'null');
  if(s)save=Object.assign(save,s);
  else{const o=JSON.parse(localStorage.getItem('tongtong-v1')||'null');if(o){if(o.coin)save.coin=o.coin;if(o.sound===false)save.sound=false;}}
}catch(e){}
/* two tabs on one device share this storage: keep the best records of both, and take coins from the latest write */
function stored(){try{return JSON.parse(localStorage.getItem('tongtong-v2')||'null');}catch(e){return null;}}
function mergeRec(o){
  if(!o)return;
  for(const k of ['best','daily'])for(const i in (o[k]||{})){const v=o[k][i];if(typeof v==='number'&&(save[k][i]==null||v<save[k][i]))save[k][i]=v;}
  for(const i in (o.stars||{}))if((o.stars[i]||0)>(save.stars[i]||0))save.stars[i]=o.stars[i];
  if(o.score){save.score=save.score||{};for(const i in o.score)if(typeof o.score[i]==='number'&&!(save.score[i]>=o.score[i]))save.score[i]=o.score[i];}
  if(o.inv&&save.inv)for(const d in o.inv){const a=save.inv[d]=save.inv[d]||[];for(const f of o.inv[d]||[])if(a.indexOf(f)<0)a.push(f);}
}
function syncCoin(){const o=stored();if(o&&o.coin&&typeof o.coin.n==='number'&&typeof o.coin.t==='number'&&(o.coin.u||0)>=(save.coin&&save.coin.u||0))save.coin={n:o.coin.n,t:o.coin.t,u:o.coin.u||0};}
function stamp(){save.coin.u=Math.max(Date.now(),(save.coin.u||0)+1);}
function persist(fresh){try{if(!fresh){const o=stored();mergeRec(o);if(o&&o.coin&&typeof o.coin.n==='number'&&(o.coin.u||0)>(save.coin&&save.coin.u||0))save.coin={n:o.coin.n,t:o.coin.t,u:o.coin.u};}localStorage.setItem('tongtong-v2',JSON.stringify(save));}catch(e){}}

/* sound: small synthesized blips */
let ac=null;
function initAudio(){if(!save.sound)return;if(!ac){try{ac=new (window.AudioContext||window.webkitAudioContext)();}catch(e){ac=null;}}if(ac&&!document.hidden)bgmStart();}
/* background music: one short chip loop per world, quiet under the effects. It follows the sound switch and stops when the app is hidden. */
const SONG={
  1:{bpm:132,wave:'square',lead:[72,0,76,0,79,0,76,0,74,0,77,0,81,0,77,0,72,0,76,0,79,0,84,0,83,0,79,0,74,0,0,0],
     bass:[48,0,55,0,48,0,55,0,50,0,57,0,50,0,57,0,48,0,55,0,48,0,55,0,43,0,50,0,43,0,50,0]},
  2:{bpm:96,wave:'triangle',lead:[69,0,0,72,0,0,76,0,74,0,0,72,0,0,71,0,69,0,0,72,0,0,77,0,76,0,0,0,74,0,0,0],
     bass:[45,0,0,0,52,0,0,0,41,0,0,0,48,0,0,0,45,0,0,0,52,0,0,0,40,0,0,0,47,0,0,0]}
};
const BGM={timer:0,t:0,step:0,song:1,out:null};
function bgmNote(mi,t,d,type,v){if(!mi)return;const o=ac.createOscillator(),gn=ac.createGain();o.type=type;o.frequency.setValueAtTime(440*Math.pow(2,(mi-69)/12),t);
  gn.gain.setValueAtTime(v,t);gn.gain.setValueAtTime(0,t+d);o.connect(gn).connect(BGM.out);o.start(t);o.stop(t+d+0.02);}
function bgmTick(){if(!ac||!BGM.out)return;const sg=SONG[BGM.song]||SONG[1],dt=60/sg.bpm/2;if(BGM.t<ac.currentTime)BGM.t=ac.currentTime+0.05;
  while(BGM.t<ac.currentTime+0.3){const i=BGM.step%sg.lead.length;bgmNote(sg.lead[i],BGM.t,dt*0.8,sg.wave,0.5);bgmNote(sg.bass[i%sg.bass.length],BGM.t,dt*0.9,'triangle',0.8);BGM.t+=dt;BGM.step++;}}
function bgmStart(){if(!ac||!save.sound||BGM.timer)return;try{BGM.out=ac.createGain();BGM.out.gain.value=0.045;BGM.out.connect(ac.destination);BGM.t=ac.currentTime+0.05;BGM.timer=setInterval(bgmTick,100);bgmTick();}catch(e){BGM.timer=0;}}
function bgmStop(){clearInterval(BGM.timer);BGM.timer=0;if(BGM.out){try{BGM.out.disconnect();}catch(e){}BGM.out=null;}}
function bgmTheme(w){if(BGM.song===w)return;BGM.song=w;BGM.step=0;}
/* phone vibration on the moments that matter; off with the VIBE switch, and at most every 80 ms */
let buzzAt=0;const BUZZ={bounce:'tickWeak',honey:'tickWeak',bubble:'softMedium',jelly:'basicMedium',spring:'basicMedium',blue:'tickMedium',star:'tap',die:'error',win:'success',wall:'tickWeak'};
function buzz(e){const ty=BUZZ[e];if(!ty||save.vib===false)return;const n=performance.now();if(n-buzzAt<80&&e!=='die'&&e!=='win')return;buzzAt=n;JBNet.Toss.haptic(ty);}
/* chip sounds: square and noise blips with hard steps in pitch, short and dry */
function tone(f1,f2,dur,type,vol,delay){
  if(!ac||!save.sound)return;
  const t=ac.currentTime+(delay||0),o=ac.createOscillator(),gn=ac.createGain();
  o.type=type||'square';o.frequency.setValueAtTime(f1,t);if(f2!==f1)o.frequency.setValueAtTime(f2,t+dur*0.5);
  gn.gain.setValueAtTime(vol||0.05,t);gn.gain.setValueAtTime(0,t+dur);
  o.connect(gn).connect(ac.destination);o.start(t);o.stop(t+dur+0.01);
}
function notes(list,type,vol,len){list.forEach((f,i)=>{if(f)tone(f,f,len,type,vol,i*len);});}
const SFX={
  bounce:()=>tone(330,262,0.04,'square',0.035),
  spring:()=>notes([392,523,659,784],'square',0.04,0.035),
  blue:()=>notes([880,1175],'square',0.035,0.03),
  jelly:()=>notes([330,440,660,880],'triangle',0.05,0.03),
  honey:()=>tone(196,165,0.06,'triangle',0.05),
  bubble:()=>notes([523,784,1047],'sine',0.06,0.03),
  star:n=>notes([988*Math.pow(1.06,n),1319*Math.pow(1.06,n)],'square',0.04,0.05),
  dash:()=>notes([660,880],'square',0.035,0.03),
  crumble:()=>tone(147,110,0.08,'square',0.04),
  die:()=>notes([523,392,262,131],'square',0.045,0.07),
  win:()=>notes([523,659,784,1047,0,1047],'square',0.045,0.08),
  wall:()=>tone(110,98,0.04,'square',0.04)
};

/* state */
let st=null,demo=null,cur=-1,deaths=0,scr='menu',parts=[],dparts=[],conf=[],deadT=0,winT=0,flash=0,shake=0,acc=0,last=0,cnt=null;
let W=0,H=0,dpr=1;
/* this attempt's inputs for the server's replay check: physics steps so far, and the steps where the direction changed */
let rec={ticks:0,d:[],dir:0};
/* the server run for the stage being played, or null (no server, offline, or still starting) */
let runP=null,runSeq=0;
const DEMO={n:'demo',m:['.........','..*...*..','.........','.........','.#######.']};

function vis(s){return s.vis||(s.vis={bt:1,tt:0,spawn:0,trail:[],prevBrk:{}});}
const dayIdx=Math.round((new Date(today.getFullYear(),today.getMonth(),today.getDate())-new Date(2026,0,1))/86400000);
function dailyDef(){const D=TT.DAILY;return D[((dayIdx%D.length)+D.length)%D.length];}
function defOf(i){return i<0?dailyDef():i<TT.LV.length?TT.LV[i]:genDef(i);}
/* endless stages: after the hand-made ones, maps are built from the same rooms with a fixed seed per stage number,
   and a search bot clears each map before it is used. Work runs in small slices while you play. */
const GEN_VER=7,GEN_KEY='jb-gen-v'+GEN_VER;try{['tongtong-gen-v4','jb-gen-v5','jb-gen-v6'].forEach(k=>localStorage.removeItem(k));}catch(e){}let genCache={};try{genCache=JSON.parse(localStorage.getItem(GEN_KEY)||'{}')||{};}catch(e){genCache={};}
const genRng=TT.rng;
function genBuild(n,attempt){
  const R=genRng(n*7919+attempt*104729);
  return TT.build(TT.plan(n,R),R,n%2===0);
}
function* genSolve(rows,beamW,seed){
  const STEP=1/240,HOLD=24,cl=s=>Object.assign({},s,{m:s.m.map(r=>r.slice()),stars:s.stars.map(x=>Object.assign({},x)),brk:Object.assign({},s.brk),spr:Object.assign({},s.spr),mov:(s.mov||[]).map(o=>Object.assign({},o)),ev:[]});
  let beam=[TT.load({m:rows})],best=-1e9,bestAt=0;const NR=genRng(seed|0);
  for(let depth=0;depth<420;depth++){
    const nx=[];
    for(const b of beam)for(const a of[-1,0,1]){const s=cl(b);for(let i=0;i<HOLD&&s.play;i++)TT.step(s,STEP,a);if(s.dead)continue;if(s.win){if(s.got===s.stars.length)return s.t;continue;}nx.push(s);}
    const seen=new Map();
    for(const s of nx){let gone=0;for(const r of s.m)for(const c of r)if(c==='.')gone++;const k=[s.got,Math.round(s.x*3),Math.round(s.y*2),Math.round(s.vx/2),Math.sign(s.vy),s.dash,gone].join('|');if(!seen.has(k))seen.set(k,s);}
    const arr=[...seen.values()].map(s=>{let d=99;for(const t of s.stars)if(!t.got)d=Math.min(d,Math.abs(t.x-s.x)+Math.abs(t.y-s.y)*1.4);if(d===99&&s.goal)d=Math.abs(s.goal.x-s.x)+Math.abs(s.goal.y-s.y)*1.4;return {s,i:0,sc:s.got*40-d*2+NR()*1.5};});
    arr.forEach((o,i)=>o.i=i);arr.sort((a,b)=>b.sc-a.sc||a.i-b.i);beam=arr.slice(0,beamW).map(o=>o.s);if(!beam.length)return null;
    // give up early on a map that stops making progress, so a bad map costs about a second, not a minute
    let pr=-1e9;for(const s of beam){const v=s.got*1000-(s.goal?Math.abs(s.goal.x-s.x):0);if(v>pr)pr=v;}
    if(pr>best+0.5){best=pr;bestAt=depth;}else if(depth-bestAt>90)return null;
    yield;
  }
  return null;
}
function* genJob(n){
  for(const w of[100,400])for(let a=0;a<12;a++){const rows=genBuild(n,a);const t=yield* genSolve(rows,w,n*2654435761+a*40503+w);if(t)return {n:'',m:rows,bot:+t.toFixed(1),dir:n%2===0?-1:1,gv:GEN_VER,h:TT.mapHash(rows)};}
  return null;
}
let genRun=null;
function genStore(n,def){if(!def)return;genCache[n]=def;const ks=Object.keys(genCache).map(Number).sort((a,b)=>a-b);while(ks.length>12)delete genCache[ks.shift()];try{localStorage.setItem(GEN_KEY,JSON.stringify(genCache));}catch(e){}}
function genWork(){if(!genRun)return;const t0=performance.now();do{const r=genRun.it.next();if(r.done){genStore(genRun.n,r.value);genRun=null;return;}}while(performance.now()-t0<8);setTimeout(genWork,0);}
function genPrep(i){if(i<TT.LV.length||genCache[i+1]||(genRun&&genRun.n===i+1))return;if(genRun)return;genRun={n:i+1,it:genJob(i+1)};setTimeout(genWork,0);}
function genDef(i){
  const n=i+1;if(genCache[n])return genCache[n];
  const it=genRun&&genRun.n===n?genRun.it:genJob(n);if(genRun&&genRun.n===n)genRun=null;
  let r;do{r=it.next();}while(!r.done);genStore(n,r.value);
  return genCache[n]||TT.LV[TT.LV.length-1];
}

if(JBNet.cfg.devTools===false)['bCoin0','bCoinF','bAll'].forEach(id=>{const b=$(id);if(b){b.hidden=true;b.style.display='none';}});
/* for a server and for tests: the generator version and a map's hash */
window.JB={genVer:GEN_VER,mapHash:TT.mapHash,genMap(n){const it=genJob(n);let r;do{r=it.next();}while(!r.done);return r.value;},dailyHash(){return TT.mapHash(dailyDef().m);},stageHash(i){return TT.mapHash(defOf(i).m);},bg(n){if(genCache[n]||genRun)return false;genRun={n,it:genJob(n)};setTimeout(genWork,0);return true;},cached(n){return genCache[n]?genCache[n].h:null;}};
function unlocked(i){return i<=0||save.all||save.best[i-1]!=null;}
let contNext=false; // the first stage after opening, when it picks up saved progress
/* the first stage with a kind of block says what it does, once */
const TIPS=[['x','금 간 블록: 밟으면 곧 부서져'],['A','가시 블록: 닿으면 터져'],['F','반딧불 블록: 잠깐씩 꺼져'],['^','스프링: 아주 높이 튀어'],['J','젤리 블록: 밟으면 더 높이 튀어'],
  ['>','화살표: 지나가면 그쪽으로 날아가'],['<','화살표: 지나가면 그쪽으로 날아가'],['H','꿀 블록: 낮게 튀어'],['B','파란 블록: 밟으면 옆으로 날아가'],['-','구름: 아래서는 지나가고 위에서는 밟혀'],['O','비눗방울: 닿으면 위로 튕겨'],['U','바람 기둥: 안에 있으면 떠올라']];
function start(i,free){
  cur=i;deaths=0;scr='game';clearTimeout(autoT);closeAll();
  TTLog.ev('stage_start',{stage:i<0?0:i+1,gv:GEN_VER,mh:TT.mapHash(defOf(i).m),coin:save.coin&&save.coin.n,free:!!free,speed:spd()});
  $('home').classList.remove('show');$('menu').classList.remove('show');$('mui').classList.remove('show');$('setting').classList.remove('show');$('clear').classList.remove('show');
  $('sn').textContent=i<0?'TODAY '+dPx:'STAGE '+(i+1);
  const th=themeOf(i);setTheme(th.w,th.p);const nn=i+1;
  $('banK').textContent=i<0?dPx:contNext?'CONTINUE':(nn%15===1?'WORLD '+TH.name:'');contNext=false;$('banT').textContent=i<0?'TODAY':'STAGE '+(i+1);
  const b=$('banner');b.classList.remove('show');void b.offsetWidth;b.classList.add('show');
  $('hint').style.opacity=1;
  retry();camSnap=true;
  // the first stage with a world's own block says what it does, once
  save.seen=save.seen||{};const mm=defOf(i).m.join('');
  for(const [c,msg] of TIPS)if(mm.indexOf(c)>=0&&!save.seen[c]){save.seen[c]=1;persist();setTimeout(()=>toast(msg),900);break;}
  if(i>=0)genPrep(i+1);
  ++runSeq;runP=JBNet.on?JBNet.startRun(JBNet.stageKey(i<0?0:i+1,dYmd),TT.mapHash(defOf(i).m),GEN_VER):null;
}
function retry(){rec={ticks:0,d:[],dir:0};st=TT.load(defOf(cur));vis(st);parts=[];deadT=0;winT=0;cnt=null;camSnap=true;hud();}
/* pause: the game stays behind a small menu with continue, coins, today's stage and settings */
let autoT=0,autoAt=0;const AUTO_MS=4500;
function menu(){clearTimeout(autoT);autoAt=0;releaseAll();if(scr==='game'&&paused())TTLog.ev('stage_pause',{stage:cur<0?0:cur+1,t:+st.t.toFixed(2)});scr='menu';conf=[];$('clear').classList.remove('show');buildMenu();$('mui').classList.add('show');}
function paused(){return st&&cur>=0&&st.play&&!st.win;}
function resume(){if(paused()){TTLog.ev('stage_resume',{stage:cur<0?0:cur+1,t:+st.t.toFixed(2)});scr='game';$('mui').classList.remove('show');}else play(cur>=0&&st?(st.win?cur+1:cur):curIdx());}
function leaveStage(){if(st&&st.play&&!st.win){TTLog.ev('stage_quit',{stage:cur<0?0:cur+1,t:+st.t.toFixed(2),deaths});if(runP){const p=runP;runP=null;p.then(r=>r&&JBNet.finish(r,{result:'quit',deaths}));}}}

function hud(){
  if(!st)return;
  $('iStarN').textContent=st.got+'/'+st.stars.length;
  $('iTime').textContent=st.t.toFixed(2);
  $('iDeath').textContent=deaths;
  const paid=cur<0||cur>=FREE;$('iCoinW').hidden=!paid;if(paid)$('iCoin').textContent=save.coin.n;
}
function fmt(t){return t==null?'-':t.toFixed(2);}
function buildMenu(){
  $('dChip').textContent=dPx;
  const ds=save.score&&save.score['d'+dKey];$('dSub').textContent=ds!=null?'오늘 최고 '+ds.toLocaleString('ko-KR')+'점':'오늘의 스테이지';
  $('bSound').textContent=save.sound?'SOUND ON':'SOUND OFF';$('bVib').textContent=save.vib===false?'VIBE OFF':'VIBE ON';
  $('bSpeed').textContent='SPEED '+spd();const i=paused()?cur:curIdx();$('mStage').textContent=paused()&&cur<0?'TODAY':'STAGE '+(i+1);$('bGo').textContent=paused()?'CONTINUE':'PLAY';
}
const STEPY=104,TOPPAD=250,BOTPAD=300;
const WG=['#0b0503','#07040b','#04030c','#020209','#000'];
function nodeY(i,h){return h-BOTPAD-i*STEPY;}
function nodeX(i){return 50+Math.sin(i*0.85+0.3)*26;}
function curIdx(){let i=0;while(save.best[i]!=null)i++;return i;}
const CLOUD='<svg viewBox="0 0 120 60"><path fill="#fff" d="M20 50a16 16 0 0 1 4-31 22 22 0 0 1 41-8 18 18 0 0 1 32 10 15 15 0 0 1 3 29z"/></svg>';
function mapDeco(w,top,bot){return '';}
function buildMap(){}
function scrollToCur(){}

/* input */
const ptrs=new Map();let order=[];const keys={L:false,R:false,last:0};
function dirNow(){
  if(order.length)return ptrs.get(order[order.length-1])==='L'?-1:1;
  if(keys.L&&keys.R)return keys.last;
  return keys.L?-1:keys.R?1:0;
}
const sideOf=x=>x<innerWidth/2?'L':'R';
const TL=$('touch');
TL.addEventListener('pointerdown',e=>{
  e.preventDefault();initAudio();if(ac&&ac.state==='suspended')ac.resume();
  ptrs.set(e.pointerId,sideOf(e.clientX));order=order.filter(i=>i!==e.pointerId);order.push(e.pointerId);
  try{TL.setPointerCapture(e.pointerId);}catch(_){}
});
TL.addEventListener('pointermove',e=>{if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,sideOf(e.clientX));});
function up(e){ptrs.delete(e.pointerId);order=order.filter(i=>i!==e.pointerId);}
TL.addEventListener('pointerup',up);TL.addEventListener('pointercancel',up);
TL.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('keydown',e=>{
  if(e.repeat)return;
  const k=e.key;
  if(k==='ArrowLeft'||k==='a'||k==='A'){keys.L=true;keys.last=-1;initAudio();}
  else if(k==='ArrowRight'||k==='d'||k==='D'){keys.R=true;keys.last=1;initAudio();}
  else if((k==='r'||k==='R')&&scr==='game'){if(st)TTLog.ev('stage_retry',{stage:cur<0?0:cur+1,t:+st.t.toFixed(2)});deaths++;retry();}
  else if(scr==='home'){if(k==='Enter')($('hCont').hidden?$('hNew'):$('hCont')).click();}
  else if(k==='Escape'){if(scr==='menu')resume();else menu();}
  else if(k==='Enter'&&scr==='clear')next();
  else if(k==='Enter'&&(scr==='game'||scr==='menu'))cycleSpeed();
});
addEventListener('keyup',e=>{const k=e.key;if(k==='ArrowLeft'||k==='a'||k==='A')keys.L=false;if(k==='ArrowRight'||k==='d'||k==='D')keys.R=false;});
function releaseAll(){keys.L=keys.R=false;ptrs.clear();order=[];}
addEventListener('blur',releaseAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseAll();bgmStop();if(ac&&ac.state==='running')ac.suspend();}else if(ac&&save.sound){if(ac.state==='suspended')ac.resume();bgmStart();}});

$('bMenu').addEventListener('click',menu);
function shown(id){return $(id).classList.contains('show');}
function onBack(){
  if(shown('quit')){$('quit').classList.remove('show');return;}
  if(['nocoin','invite','ad','setting'].some(shown)){if(shown('ad'))$('adClose').click();closeAll();return;}
  if(scr==='game'||scr==='clear'){menu();return;}
  if(scr==='menu'){leaveStage();home();return;}
  $('quit').classList.add('show');
}
$('qStay').addEventListener('click',()=>$('quit').classList.remove('show'));
$('qExit').addEventListener('click',()=>{$('quit').classList.remove('show');persist();TTLog.ev('app_exit',{stage:curIdx()+1});TTLog.flush();JBNet.Toss.close();});
JBNet.Toss.onBack(onBack);
$('bRetry').addEventListener('click',()=>{if(st&&!st.win){TTLog.ev('stage_retry',{stage:cur<0?0:cur+1,t:+st.t.toFixed(2)});deaths++;retry();}});
$('daily').addEventListener('click',()=>{if(cur>=0)leaveStage();play(-1);});
$('bGo').addEventListener('click',resume);
$('bMain').addEventListener('click',()=>{leaveStage();home();});
/* main screen: today's progress board and continue / start over */
let newArm=0,homeSeq=0;
function home(){
  clearTimeout(autoT);autoAt=0;releaseAll();scr='home';
  ['clear','mui'].forEach(id=>$(id).classList.remove('show'));closeAll();
  {const th=themeOf(curIdx());setTheme(th.w,th.p);}
  buildHome();$('home').classList.add('show');
  TTLog.ev('main_view',{stage:curIdx()+1,cleared:Object.keys(save.best).length});
  loadHome();
}
function buildHome(){
  const i=curIdx();clearTimeout(newArm);newArm=0;
  $('hCont').hidden=i<=0;$('hContS').textContent='STAGE '+(i+1)+'부터';
  $('hNewT').textContent=i>0?'NEW GAME':'START';$('hNewS').textContent=i>0?'STAGE 1부터':'';
  $('hNew').classList.toggle('pri',i<=0);$('hNew').classList.remove('warn');
  $('hDay').textContent=dPx;
}
$('hCont').addEventListener('click',()=>{const i=curIdx();TTLog.ev('main_choice',{choice:'continue',stage:i+1});contNext=i>0;play(i);});
$('hNew').addEventListener('click',()=>{
  const i=curIdx();
  if(i>0&&!newArm){ // a second tap starts over, so a stray tap doesn't wipe progress
    $('hNewT').textContent='NEW GAME?';$('hNewS').textContent='한 번 더 누르면 STAGE 1부터 다시 해';$('hNew').classList.add('warn');
    newArm=setTimeout(buildHome,3500);return;
  }
  clearTimeout(newArm);newArm=0;
  TTLog.ev('main_choice',{choice:i>0?'restart':'start',from:i+1});
  if(i>0){save.best={};save.stars={};persist(true);} // stage progress only: coins, best scores and today's stage stay
  play(0);
});
function loadHome(){
  const seq=++homeSeq;
  if(!JBNet.on){drawHome(sampleDaily(),null,'SAMPLE');return;}
  drawHome(null,null,'LOADING');
  JBNet.dailyProgress(10).then(j=>{if(seq!==homeSeq)return;
    if(!j){drawHome(null,null,'OFFLINE');TTLog.ev('main_rank',{status:'offline',net:netCodes()});return;}
    drawHome((j.top||[]).map(r=>({n:r.nick,stage:r.stage,t:r.t,rank:r.rank,me:!!r.me})),j.me,'');
    TTLog.ev('main_rank',{status:'ok',of:j.of||0,rank:j.me&&j.me.rank||0,stage:j.me&&j.me.stage||0});
  },()=>{if(seq===homeSeq)drawHome(null,null,'OFFLINE');});
}
function sampleDaily(){
  const R=genRng(+dYmd||1);return RNAMES.slice(0,10).map(n=>({n,stage:3+Math.floor(R()*22),t:+(6+R()*30).toFixed(2)}))
    .sort((a,b)=>b.stage-a.stage||a.t-b.t).map((r,i)=>({...r,rank:i+1}));
}
function drawHome(rows,me,note){
  const li=r=>'<li class="'+(r.me?'mine':'')+'"><span class="r">'+r.rank+'</span><span class="nm">'+esc(r.n)+'</span><span class="s">'+r.stage+'</span><span class="v">'+(+r.t).toFixed(2)+'</span></li>';
  let h='';
  if(rows&&rows.length){h=rows.map(li).join('');if(me&&me.rank&&!rows.some(r=>r.me))h+=(me.rank>rows.length+1?'<li class="gap">...</li>':'')+li({n:'YOU',stage:me.stage,t:me.t,rank:me.rank,me:true});}
  else if(rows)h='<li class="empty">NO RECORD TODAY</li>';
  $('hList').innerHTML=h;$('hNote').textContent=note||'';
}
$('bSpeed').addEventListener('click',cycleSpeed);
$('bSet').addEventListener('click',()=>{$('logN').textContent='로그 '+TTLog.count()+'개';$('logOut').hidden=true;$('setting').classList.add('show');});
$('bLogCopy').addEventListener('click',()=>{const j=TTLog.exportJSON(),o=$('logOut');const fb=()=>{o.value=j;o.hidden=false;o.focus();o.select();toast('아래 칸을 복사해');};try{navigator.clipboard.writeText(j).then(()=>toast('로그 '+TTLog.count()+'개 복사함'),fb);}catch(_){fb();}});
$('bLogClear').addEventListener('click',()=>{TTLog.clear();$('logN').textContent='로그 0개';toast('로그 지움');});
$('setClose').addEventListener('click',()=>$('setting').classList.remove('show'));
$('bAll').addEventListener('click',()=>{const i=cur>=0?cur:curIdx();if(save.best[i]==null)save.best[i]=99;persist();leaveStage();closeAll();play(i+1);toast('SKIP > STAGE '+(i+2));});
$('bSound').addEventListener('click',()=>{save.sound=!save.sound;persist();buildMenu();if(save.sound)initAudio();else bgmStop();});
$('bVib').addEventListener('click',()=>{save.vib=save.vib===false;persist();buildMenu();if(save.vib!==false)JBNet.Toss.haptic('tap');});
$('bReset').addEventListener('click',()=>{save.best={};save.stars={};save.daily={};persist(true);buildMenu();toast('기록 지움');});
addEventListener('storage',e=>{if(e.key!=='tongtong-v2')return;const o=stored();if(!o)return;mergeRec(o);syncCoin();coinUI();if(scr==='menu')buildMenu();});
function next(){clearTimeout(autoT);autoAt=0;if(cur>=0)play(cur+1);else play(curIdx());}
$('bNext').addEventListener('click',next);
$('bAgain').addEventListener('click',()=>{clearTimeout(autoT);autoAt=0;play(cur);});
$('bHome').addEventListener('click',menu);
$('bShare').addEventListener('click',()=>{
  const best=save.daily[dKey];TTLog.ev('daily_share',{stage:0,t:+st.t.toFixed(2)});
  const sc=scoreOf(st),txt='점핑볼 TODAY '+dPx+'\n'+sc.total+'점 / STAR '+st.got+'/'+st.stars.length+' / '+st.t.toFixed(2)+'s / MISS '+deaths+(best!=null?'\nBEST '+best.toFixed(2)+'s':'');
  try{navigator.clipboard.writeText(txt).then(()=>toast('COPIED'),()=>toast(txt.split('\n')[1]));}catch(_){toast(txt.split('\n')[1]);}
});
/* score: 100 a star, plus up to 1000 for speed against the bot's run (full at the bot's time, none at three times it) */
const STAR_PT=100,SPEED_MAX=1000;
function scoreOf(s){const t=s.t,par=s.def&&s.def.bot,starPts=s.got*STAR_PT,bonus=par?Math.round(SPEED_MAX*Math.max(0,Math.min(1,(par*3-t)/(par*2)))):0;return {starPts,bonus,total:starPts+bonus};}
/* rankings per stage. No server yet, so a sample board stands in: same sample players for everyone, built from the stage number.
   Later: replace Rank.provider with one that sends the score to our server and returns the board. Toss's own leaderboard
   takes one score per mini-app, so it gets the total of best scores (tossSubmit). */
const RNAMES=['벽돌왕','kimjh','공굴리기','새벽3시','별수집','minsu_k','출구장인','ㅈㅈ','느긋','빠른손','hyun','레트로','한판만','공공공','zzz'];
const Rank={
  provider:'sample',
  board(key,mine){
    let seed=0;for(const ch of String(key))seed=(seed*31+ch.charCodeAt(0))|0;const R=genRng(seed);
    const full=mine.max,rows=[];for(let i=0;i<RNAMES.length;i++)rows.push({n:RNAMES[i],score:Math.round(full*(0.35+0.62*Math.pow(R(),0.7))/10)*10});
    rows.push({n:'YOU',score:mine.score,me:true});rows.sort((a,b)=>b.score-a.score||(a.me?-1:1));
    const rank=rows.findIndex(r=>r.me)+1;return {rank,of:rows.length,rows,sample:true};
  }
};
function tossSubmit(total){if(total>0)JBNet.Toss.leaderboard(total);}
let shownScore=0;
function drawRank(rows,rank,of,sample,note){
  const li=r=>'<li class="'+(r.me?'mine':'')+'"><span class="r">'+r.rank+'</span><span class="nm">'+esc(r.n)+'</span><span class="v">'+r.score+'</span></li>';
  const top=rows.filter(r=>r.rank<=3),me=rows.find(r=>r.me&&r.rank>3);
  let html=top.map(li).join('')+(me?(me.rank>4?'<li class="gap">...</li>':'')+li(me):'');
  if(!html)html=li({n:'YOU',score:rows.length?rows[0].score:shownScore,rank:'-',me:true});
  $('blist').innerHTML=html;
  $('bTitle').innerHTML=rank?'RANK <i>'+rank+'/'+of+'</i>':'RANK';
  $('bNote').textContent=note||(sample?'SAMPLE':'');
  $('board').hidden=false;
}
function esc(t){return String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');}
function sampleRank(key,score,max){
  const b=Rank.board(key,{score,max});
  drawRank(b.rows.map((r,i)=>({n:r.n,score:r.score,me:r.me,rank:i+1})),b.rank,b.of,true);
  TTLog.ev('rank_view',{stage:cur<0?0:cur+1,rank:b.rank,of:b.of,score,sample:true});
}
function serverRank(j,score){
  const rows=(j.top||[]).map(r=>({n:r.nick,score:r.score,rank:r.rank,me:!!r.me}));
  if(!rows.some(r=>r.me))rows.push({n:'YOU',score:j.best!=null?j.best:j.score!=null?j.score:score,rank:j.rank||'-',me:true});
  const why=j.reason?' '+String(j.reason).toUpperCase().replace(/[^A-Z0-9_]/g,'').slice(0,16):'';
  const note=j.status==='pending'?'CHECKING':j.status==='rejected'?'NOT COUNTED'+why:j.listed===false?'NOT LISTED YET':'';
  drawRank(rows,j.rank,j.of,false,note);
  TTLog.ev('rank_view',{stage:cur<0?0:cur+1,rank:j.rank||0,of:j.of||0,score:j.score!=null?j.score:score,sample:false,status:j.status||'',reason:j.reason||'',listed:j.listed!==false,verified:!!j.verified,net:netCodes()});
}
/* with a server: send the clear and show its board; slow or failed answers fall back to my score alone */
function netCodes(){const l=JBNet.state().last||{};return [l.auth,l.start,l.finish].map(x=>x||'-').join(',');}
/* Toss's own leaderboard: only when my checked total went up, once per total */
function tossFromServer(j){if(!j||!j.improved||j.total==null||cur<0||j.total===save.tossTot)return;save.tossTot=j.total;persist();
  const p=JBNet.Toss.leaderboard(j.total);if(p&&p.then)p.then(r=>TTLog.ev('toss_lb',{total:j.total,ok:!!r}),()=>TTLog.ev('toss_lb',{total:j.total,ok:false}));}
function showRank(key,score,max,res){shownScore=score;
  if(!res){sampleRank(key,score,max);return;}
  const seq=runSeq;let shown=false;
  drawRank([{n:'YOU',score,rank:'-',me:true}],0,0,false,'');
  const slow=setTimeout(()=>{if(!shown&&seq===runSeq)$('bNote').textContent='LOADING';},1500);
  res.then(j=>{clearTimeout(slow);shown=true;if(seq!==runSeq||scr!=='clear')return;
    if(j&&j.status!=='closed'){serverRank(j,score);tossFromServer(j);}
    else{$('bNote').textContent='OFFLINE';TTLog.ev('rank_view',{stage:cur<0?0:cur+1,rank:0,of:0,score,sample:false,status:'offline',net:netCodes()});}},
    e=>{clearTimeout(slow);shown=true;if(seq===runSeq&&scr==='clear')$('bNote').textContent='OFFLINE';TTLog.ev('rank_view',{stage:cur<0?0:cur+1,rank:0,of:0,score,sample:false,status:'error',err:String(e&&e.message||e).slice(0,80),net:netCodes()});});
}
let toastT=0;
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),1800);}


/* play coins: one per run, refill over time, extra from ads and invites */
const MAXC=5,INT=4*60*1000;
if(!save.coin||typeof save.coin.n!=='number')save.coin={n:MAXC,t:Date.now()};
if(!save.inv||typeof save.inv!=='object')save.inv={};
for(const k in save.inv)if(k!==dKey)delete save.inv[k];
function coinTick(){
  const c=save.coin,now=Date.now();
  if(!(c.t<=now))c.t=now;
  if(c.n>=MAXC){c.t=now;return;}
  const k=Math.floor((now-c.t)/INT);
  if(k>0){TTLog.ev('coin_refill',{n:Math.min(MAXC,c.n+k)-c.n});c.n=Math.min(MAXC,c.n+k);c.t=c.n>=MAXC?now:c.t+k*INT;stamp();persist();}
}
function nextIn(){const c=save.coin;return c.n>=MAXC?0:Math.max(0,INT-(Date.now()-c.t));}
function mmss(ms){const s=Math.ceil(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function adBtn(){if(!JBNet.Toss.real)return;const r=JBNet.Toss.adReady();$('ncAd').disabled=!r;$('ncAdT').textContent=r?'광고 보기':'광고 준비 중';}
function coinUI(){
  coinTick();if($('nocoin').classList.contains('show'))adBtn();const c=save.coin,txt=c.n+'/'+MAXC,full=c.n>=MAXC;
  $('cN').textContent=txt;$('cT').textContent=full?'FULL':mmss(nextIn());
  $('ncNext').textContent=full?'코인 가득':'다음 코인 '+mmss(nextIn());
  $('ncN').textContent=txt;$('ncBig').classList.toggle('empty',c.n<=0);
  $('cCoin').textContent='COIN '+txt+(full?'':' NEXT '+mmss(nextIn()));
}
let pending=null;
const FREE=4; // stages 1 to 4 need no coin
/* game speed, like the classic: 1 slowest, 3 normal, 5 fastest. Records and stars count game time, so speed doesn't change them. */
const SPD=[0,0.6,0.8,1,1.2,1.4];
function spd(){const v=save.speed;return v>=1&&v<=5?v:3;}
let spdT=0;
function setSpeed(v){save.speed=v;persist();TTLog.ev('speed_change',{speed:v,stage:cur<0?0:cur+1});const b=$('spd');b.textContent='SPEED '+v;b.classList.add('show');clearTimeout(spdT);spdT=setTimeout(()=>b.classList.remove('show'),1100);$('bSpeed').textContent='SPEED '+v;}
function cycleSpeed(){setSpeed(spd()%5+1);}
function play(i){
  initAudio();if(!unlocked(i)){toast('LOCKED');return;}
  if(i>=0&&i<FREE){start(i,true);return;}
  syncCoin();coinTick();const c=save.coin;
  if(c.n<=0){TTLog.ev('coin_empty',{stage:i<0?0:i+1});pending=i;openCoin(true);return;}
  if(c.n===MAXC)c.t=Date.now();
  c.n--;stamp();persist();TTLog.ev('coin_spend',{n:c.n});coinUI();start(i);
}
function openCoin(empty){
  $('ncTitle').textContent=empty?'코인 없음':'코인 받기';
  const ad=JBNet.Toss.adOn(),inv=JBNet.Toss.inviteOn();
  $('ncAd').hidden=!ad;adBtn();$('ncInv').hidden=!inv;$('ncInv').classList.toggle('pri',!ad&&inv);$('ncWait').classList.toggle('pri',!ad&&!inv);$('ncWait').classList.toggle('ghost',ad||inv);
  coinUI();$('nocoin').classList.add('show');
}
function closeAll(){['nocoin','invite','ad','setting','quit'].forEach(id=>$(id).classList.remove('show'));}
function gain(n,why){
  TTLog.ev('coin_gain',{n,src:why.indexOf('광고')>=0?'ad':'invite'});
  syncCoin();save.coin.n+=n;if(save.coin.n>=MAXC)save.coin.t=Date.now();stamp();persist();coinUI();
  toast('COIN +'+n);SFX.star(3);
  if(pending!==null){const p=pending;pending=null;closeAll();play(p);}
}
$('cPlus').addEventListener('click',()=>{pending=null;openCoin(false);});
$('ncWait').addEventListener('click',()=>{pending=null;closeAll();});
let adT=null;
$('ncAd').addEventListener('click',()=>{
  TTLog.ev('ad_open');
  if(JBNet.Toss.real){
    if(!JBNet.Toss.adReady()){toast('광고 준비 중이야');JBNet.Toss.loadAd();return;}
    JBNet.Toss.showAd(()=>{TTLog.ev('ad_done');gain(1,'광고 보상');},r=>{if(!r.rewarded){TTLog.ev('ad_abort',{reason:r.reason});toast(r.reason==='closed'?'끝까지 봐야 받아':'광고를 못 불러왔어');}});
    return;
  }
  $('ad').classList.add('show');$('adGet').hidden=true;$('adN').textContent='5';$('adBar').style.width='0%';
  const t0=performance.now();clearInterval(adT);
  adT=setInterval(()=>{const e=(performance.now()-t0)/1000;$('adN').textContent=Math.max(0,Math.ceil(5-e));$('adBar').style.width=Math.min(100,e/5*100)+'%';
    if(e>=5){clearInterval(adT);adT=null;TTLog.ev('ad_done');$('adN').textContent='OK';$('adGet').hidden=false;}},100);
});
$('adClose').addEventListener('click',()=>{if(adT){TTLog.ev('ad_abort');clearInterval(adT);adT=null;toast('끝까지 봐야 받아');}$('ad').classList.remove('show');});
$('adGet').addEventListener('click',()=>{$('ad').classList.remove('show');gain(1,'광고 보상');});
const FRIENDS=['민지','도윤','서연','하준','지우'];
function invList(){
  const sent=save.inv[dKey]||[];
  $('invList').innerHTML=FRIENDS.map(f=>{const s=sent.indexOf(f)>=0;return '<li><span class="av">'+f[0]+'</span><span class="nm">'+f+'</span><button data-f="'+f+'"'+(s?' disabled':'')+'>'+(s?'보냄':'보내기')+'</button></li>';}).join('');
}
$('ncInv').addEventListener('click',()=>{
  TTLog.ev('invite_open');
  if(JBNet.Toss.real&&JBNet.Toss.inviteOk()){
    JBNet.Toss.invite(()=>{const n=save.inv[dKey]=save.inv[dKey]||[];if(n.length>=JBNet.cfg.inviteDailyMax){toast('오늘 초대 보상은 다 받았어');return;}n.push('toss');persist();gain(1,'초대');},
      d=>TTLog.ev('invite_close',{sent:d&&d.sentRewardsCount||0,reason:d&&d.closeReason||d&&d.error||''}));
    return;
  }
  invList();$('invite').classList.add('show');});
$('invClose').addEventListener('click',()=>$('invite').classList.remove('show'));
$('invList').addEventListener('click',e=>{
  const b=e.target.closest('button[data-f]');if(!b||b.disabled)return;
  (save.inv[dKey]=save.inv[dKey]||[]).push(b.dataset.f);persist();invList();gain(1,b.dataset.f+' 초대');
});
$('bCoin0').addEventListener('click',()=>{save.coin={n:0,t:Date.now(),u:(save.coin.u||0)};stamp();persist();coinUI();toast('COIN 0');});
$('bCoinF').addEventListener('click',()=>{save.coin={n:MAXC,t:Date.now(),u:(save.coin.u||0)};stamp();save.inv={};persist();coinUI();toast('COIN 5');});
let coinAt=0;
/* clear screen */
function showClear(){
  scr='clear';
  const t=+st.t.toFixed(2),daily=cur<0,prev=daily?save.daily[dKey]:save.best[cur],isNew=prev==null||t<prev;
  if(isNew){if(daily)save.daily[dKey]=t;else save.best[cur]=t;}
  const sc=scoreOf(st),max=st.stars.length*STAR_PT+SPEED_MAX;
  save.score=save.score||{};const sk=daily?'d'+dKey:String(cur),pb=save.score[sk],bestScore=pb==null||sc.total>pb;
  if(bestScore)save.score[sk]=sc.total;
  TTLog.ev('stage_clear',{stage:cur<0?0:cur+1,gv:GEN_VER,mh:TT.mapHash(st.def?st.def.m:defOf(cur).m),t,speed:spd(),score:sc.total,starPts:sc.starPts,bonus:sc.bonus,got:st.got,total:st.stars.length,blue:st.blueN||0,ring:st.ringN||0,jel:st.jelN||0,bub:st.bubN||0,hon:st.honN||0,hid:st.hidGot||0,hidN:st.hidN||0,deaths,first:prev==null,best:isNew,bestScore});
  persist();
  let res=null;
  if(JBNet.on){
    const p=runP||Promise.resolve(null);runP=null;
    res=p.then(r2=>r2?JBNet.finish(r2,{result:'clear',t,got:st.got,deaths,inputs:{v:1,ticks:rec.ticks,d:rec.d.slice()}}):null);
  }else{let sum=0;for(const k in save.score)if(k[0]!=='d')sum+=save.score[k];tossSubmit(sum);}
  $('ct').textContent=daily?'TODAY CLEAR':'STAGE '+(cur+1)+' CLEAR';
  cnt={t:0,to:t};
  $('cScore').textContent=sc.total;
  $('cStar').textContent=st.got+'/'+st.stars.length+' x'+STAR_PT+' '+sc.starPts;
  $('cBonus').textContent='+'+sc.bonus;
  $('cBest').textContent=save.score[sk]||sc.total;
  $('cmeta').textContent='MISS '+deaths;
  $('cnew').hidden=!(bestScore&&pb!=null);$('cCoin').hidden=!daily&&cur+1<FREE;
  $('bNext').hidden=daily;$('bShare').hidden=!daily;
  autoAt=daily?0:performance.now()+AUTO_MS;$('bNext').textContent='NEXT';
  if(!daily)autoT=setTimeout(()=>{if(scr==='clear')next();},AUTO_MS);
  showRank(daily?'daily-'+dKey:'stage-'+(cur+1),sc.total,max,res);
  $('clear').classList.add('show');
}

/* ---------- drawing: crisp pixels only, no gradients, glows or soft edges ---------- */
function resize(){
  dpr=Math.min(window.devicePixelRatio||1,2);W=innerWidth;H=innerHeight;
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
  terrainCache.clear();
}
addEventListener('resize',resize);
const PXF='BrickPx,ui-monospace,Menlo,monospace';
if(document.fonts&&document.fonts.load)document.fonts.load('16px BrickPx').then(()=>terrainCache.clear(),()=>{});

/* pixel art, drawn by hand on a 16 grid with one small palette. Each letter is one colour; '.' is see-through. */
const PC0={d:'#2b0e07',h:'#d9824f',b:'#a8502f',s:'#6b2a15',c:'#f0b07c',
  D:'#3a352d',w:'#ece4d2',G:'#bdb3a0',g:'#80776a',
  n:'#1c1925',m:'#3a3549',k:'#09080c',y:'#ffd23f',r:'#e0452f',
  W:'#ffffff',V:'#e9e9f0',L:'#b3b3bf',M:'#5f5f6b',
  Y:'#ffd23f',o:'#7a4800',q:'#fff2b0',
  e:'#2c6a27',E:'#7cc25f',u:'#16245e',U:'#5068d8',v:'#8fa3ff',p:'#2f43a8',i:'#dfe5ff'};
/* two worlds, each with its own look: 1 jelly sky (stages 1-15), 2 moonlit forest (16-30), then they take turns.
   Each sprite has its own small palette; S() puts its colours on unique PC keys so both worlds' sprites live side by side. */
const PC=Object.assign({},PC0);
let _pcN=0;
function S(pal,rows){const mp={};for(const k in pal){const ch=String.fromCharCode(0x100+(_pcN++));PC[ch]=pal[k];mp[k]=ch;}
  return rows.map(r=>[...r].map(c=>c==='.'?'.':mp[c]).join(''));}
function F(w,h,f){const o=[];for(let y=0;y<h;y++){let r='';for(let x=0;x<w;x++)r+=f(x,y)||'.';o.push(r);}return o;}
function inRR(x,y,w,h,r){if(x<0||y<0||x>=w||y>=h)return false;const cx=x<r?r:x>w-1-r?w-1-r:x,cy=y<r?r:y>h-1-r?h-1-r:y,dx=x-cx,dy=y-cy;return dx*dx+dy*dy<=r*r+0.6;}
function edgeRR(x,y,w,h,r){return inRR(x,y,w,h,r)&&!(inRR(x-1,y,w,h,r)&&inRR(x+1,y,w,h,r)&&inRR(x,y-1,w,h,r)&&inRR(x,y+1,w,h,r));}
function hsh(x,y,k){return (((x*73856093)^(y*19349663)^((k||0)*83492791))>>>0);}
function solidAt(s,x,y){return !!(s&&s.m[y]&&s.m[y][x]==='#');}
function pxRect(c,x,y,w,h,col){c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}

/* blocks both worlds share: J jelly (bounces higher) and F firefly block (lights up and goes out) */
const SHARED={
  jelly:S({o:'#8a1f45',b:'#ff6f9a',h:'#ffb3c9',s:'#d9426f',w:'#ffffff'},F(16,16,(x,y)=>{
    if(!inRR(x,y,16,16,4))return '';if(edgeRR(x,y,16,16,4))return 'o';
    if((x===4&&y===3)||(x===5&&y===3)||(x===3&&y===4))return 'w';
    if((y===6||y===10)&&x>=4&&x<=11&&((x+(y>>2))%4<2))return 'h';
    if(y>=13||x>=13)return 's';if(y<=2)return 'h';return 'b';})),
  fly:S({o:'#0f1a2e',b:'#24345a',g:'#f4ff8a',G:'#b6e34a',w:'#e8f3ff'},F(16,16,(x,y)=>{
    if(!inRR(x,y,16,16,2))return '';if(edgeRR(x,y,16,16,2))return 'o';
    const d=Math.hypot(x-7.5,y-8);if(d<2.2)return 'g';if(d<3.6)return 'G';
    if((x===4||x===11)&&y===4)return 'w';if((x===5||x===10)&&y===5)return 'w';
    return 'b';})),
  flyDim:S({o:'#0f1a2e',b:'#1b2746',G:'#5f7a30'},F(16,16,(x,y)=>{
    if(!inRR(x,y,16,16,2))return '';if(edgeRR(x,y,16,16,2))return 'o';
    const d=Math.hypot(x-7.5,y-8);if(d<3)return 'G';return 'b';})),
  flyOff:S({o:'rgba(244,255,138,.45)'},F(16,16,(x,y)=>((x===0||x===15||y===0||y===15)&&((x+y)%3===0))?'o':'')),
  honey:S({o:'#6b3a06',b:'#f0a52a',h:'#ffd27a',s:'#c97a12',w:'#fff3cf'},F(16,16,(x,y)=>{
    if(!inRR(x,y,16,16,2))return '';if(edgeRR(x,y,16,16,2))return 'o';
    const drip=[2,3,2,5,3,2,2,6,3,2,4,2,2,5,2,2][x];if(y<=drip)return y===1&&(x===3||x===4)?'w':'h';
    if((x===5&&y===9)||(x===10&&y===11)||(x===8&&y===7))return 'h';
    if(y>=13||x>=13)return 's';return 'b';})),
  bubble:S({o:'#5fb8e8',w:'#ffffff',b:'rgba(190,235,255,.45)',p:'#ff9bd2'},F(16,16,(x,y)=>{
    const d=Math.hypot(x-7.5,y-7.5);if(d>6.6)return '';if(d>5.6)return (x+y)%7===0?'p':'o';
    if((x===5&&y===4)||(x===4&&y===5)||(x===5&&y===5))return 'w';return 'b';})),
  bubblePop:S({o:'rgba(95,184,232,.5)'},F(16,16,(x,y)=>{const d=Math.hypot(x-7.5,y-7.5);return d<=6.6&&d>5.6&&(x+y)%3===0?'o':'';}))

};

/* ---- world 1: jelly sky ---- */
const T1=(function(){
  const sem={d:'#7a2a55',h:'#ffd1e1',b:'#ff8fc0',e:'#ff8fc0',E:'#ffffff',L:'#c05a90',r:'#ff5a8a',
    k2:'#2b3f86',k3:'#2b3f86',a1:'#1b5f8c',a2:'#bfe9ff',y:'#ff5a8a',pB:'#ffffff',V:'#ffd93b',v:'#a8e4ff',Y:'#ff5a8a',q:'#ffffff',
    G:'#e8b56a',g:'#8a5426',pg:'rgba(43,63,134,.22)',pS:'#ff5a8a',pG:'#2ea57b',pM:'#ffd93b'};
  const TC=['rgba(255,255,255,.3)','rgba(255,255,255,.5)','rgba(255,255,255,.7)','#ffffff'];
  const JP={o:'#1d6e55',b:'#4fd19b',h:'#9ff0c9',s:'#2ea57b',w:'#ffffff',c:'#fffaf0',C:'#f2cfe0',p:'#ff6f9f',y:'#ffd23f',u:'#5ab0ff'};
  function blk(kind){return S(JP,F(16,16,(x,y)=>{
    if(!inRR(x,y,16,16,3))return '';
    if(edgeRR(x,y,16,16,3))return 'o';
    if(kind==='T'){const drip=[5,6,4,7,5,4,6,8,5,4,7,5,4,6,5,4][x];if(y<drip)return y===drip-1?'C':'c';}
    if((x===3&&(y===3||y===4))||(x===4&&y===3))return kind==='T'?'':'w';
    if(y>=13||x>=13)return 's';
    if(y<=2||x<=2)return 'h';
    if(kind==='B'){const d=(x-10)*(x-10)+(y-9)*(y-9);if(d<=5)return d>=3?'h':'w';}
    if(kind==='C'){const sp={'5,7':'p','9,5':'y','11,10':'u','6,11':'y','8,8':'p'};if(sp[x+','+y])return sp[x+','+y];}
    return 'b';}));}
  const BALL={o:'#b86a14',y:'#ffd93b',l:'#fff2a0',s:'#f0b020',k:'#2a1a10',p:'#ff8fa8',b:'#ff9a2a'};
  const SP=Object.assign({brickA:blk('A'),brickB:blk('B'),brickC:blk('C'),brickT:blk('T'),
    stone:S({o:'#8a5426',b:'#e8b56a',h:'#f6d49a',k:'#5b3417'},F(16,16,(x,y)=>{
      if(!inRR(x,y,16,16,2))return '';if(edgeRR(x,y,16,16,2))return 'o';
      const chips=['4,4','11,3','3,10','12,11','8,13','6,7'];if(chips.includes(x+','+y)||chips.includes((x-1)+','+y))return 'k';
      const cr=[[8,2],[8,3],[9,4],[9,5],[8,6],[8,7],[9,8],[10,9],[10,10],[9,11]];if(cr.some(p=>p[0]===x&&p[1]===y))return 'k';
      if(y<=2)return 'h';return 'b';})),
    bomb:S({o:'#3c1a5c',b:'#8a4fc0',h:'#b98ae6',s:'#f7e6ff',w:'#ffffff',k:'#1a0b2a'},F(16,16,(x,y)=>{
      const dx=x-7.5,dy=y-8.5,d=Math.sqrt(dx*dx+dy*dy);
      const sp=[[7,0],[8,0],[7,1],[8,1],[0,8],[0,9],[1,8],[1,9],[15,8],[15,9],[14,8],[14,9],[2,3],[3,3],[3,4],[13,3],[12,3],[12,4],[2,14],[3,14],[3,13],[13,14],[12,14],[12,13],[7,15],[8,15]];
      if(d<=5.6){if(d>4.6)return 'o';
        if((x===5||x===6)&&(y===7||y===8))return x===6&&y===8?'k':'w';if((x===9||x===10)&&(y===7||y===8))return x===9&&y===8?'k':'w';
        if((x===4&&y===6)||(x===5&&y===6)||(x===10&&y===6)||(x===11&&y===6))return 'k';
        if(y===11&&x>=6&&x<=9)return (x%2)?'k':'o';
        if(dx<-1&&dy<-1)return 'h';return 'b';}
      if(sp.some(p=>p[0]===x&&p[1]===y))return 's';return '';})),
    blue:S({o:'#1b5f8c',b:'#45b8f0',h:'#a8e4ff',w:'#ffffff',s:'#2a8fc8'},F(16,16,(x,y)=>{
      if(!inRR(x,y,16,16,3))return '';if(edgeRR(x,y,16,16,3))return 'o';
      const bub=[[5,10,2],[10,6,1.6],[11,11,1],[4,5,1]];for(const b of bub){const d=Math.hypot(x-b[0],y-b[1]);if(d<=b[2]+0.3)return d>b[2]-0.8?'w':'h';}
      if(y>=13)return 's';if(y<=2)return 'h';return 'b';})),
    star:S({k:'#7a2040',r:'#ff5a8a',R:'#ffffff'},[
      '...kkk...','.kkrrrkk.','.krRRrrk.','krRrrRrrk','krRrRrRrk','krrRrrRrk','.krrRRrk.','.kkrrrkk.','...kkk...','.........']),
    ball:S(BALL,['...oooo...','.ooyyyyoo.','.oyllyyyo.','oyllyyyyso','oyykyykyso','oyyybbyyso','oypyyyypso','.oyyyyyso.','.oossssoo.','...oooo...']),
    ballSq:S(BALL,['...oooooo...','.ooyyyyyyoo.','oyllyyyyyyso','oyykyyyykyso','oyyyybbyyyso','oypyyyyyypso','.oossssssoo.','...oooooo...']),
    ballSt:S(BALL,['..oooo..','.oyyyyo.','oyllyyso','oylyyyso','oykyykso','oyybbyso','oypyypso','oyyyyyso','oyyyyyso','oyyyysso','.oyssso.','..oooo..'])
  },SHARED);
  function brickAt(x,y,s){if(!solidAt(s,x,y-1))return 'brickT';const k=hsh(x,y)%11;return k<7?'brickA':k<9?'brickB':'brickC';}
  const SKY=[['#6ec6f5','#82cff7','#97d8f9','#acdffa','#c2e8fc','#d6f0fd'],['#ff9a7b','#ffad86','#ffbf93','#ffd0a3','#ffe0b8','#ffedcf'],['#73c8f5','#87d1f7','#9bd9f9','#b0e1fa','#c5e9fc','#daf2fd']];
  const CL=['...XXX......','..XXXXX.XX..','.XXXXXXXXXX.','XXXXXXXXXXXX','.SSSSSSSSSS.'];
  const RB=['#ff6b6b','#ffa94d','#ffe066','#69db7c','#4dabf7','#9775fa'];
  function BG(c,W,H,cam,TS,ph,now){
    const sky=SKY[ph],n=sky.length;for(let i=0;i<n;i++)pxRect(c,0,Math.floor(H*i/n),W,Math.ceil(H/n)+1,sky[i]);
    const par=cam*TS*0.25;
    if(ph===1){const sx=Math.round(W*0.3),sy=Math.round(H*0.62),R=40;for(let y=-R;y<=0;y+=4)for(let x=-R;x<=R;x+=4)if(x*x+y*y<=R*R)pxRect(c,sx+x,sy+y,4,4,x*x+y*y>(R-6)*(R-6)?'#ffb36b':'#fff0a8');}
    if(ph===2){const cx=Math.round(W*0.5-par*0.1),cy=Math.round(H*0.66),R0=Math.round(W*0.5);for(let k=0;k<RB.length;k++){const r1=R0-k*7,r2=r1-7;c.fillStyle=RB[k];for(let y=-r1;y<=0;y+=4)for(let x=-r1;x<=r1;x+=4){const d=x*x+y*y;if(d<=r1*r1&&d>r2*r2)c.fillRect(cx+x,cy+y,4,4);}}}
    const q=6,cw=ph===1?'#fff1f0':'#ffffff',cs=ph===1?'#f6c3c8':'#d9eefb';
    [[30,0.16],[250,0.28],[120,0.48],[330,0.62],[-60,0.36]].forEach(([x0,yf],k)=>{
      const span=W+120,x=((x0-par*(0.6+k*0.15))%span+span)%span-90,y=Math.round(H*yf);
      for(let j=0;j<CL.length;j++)for(let i=0;i<CL[j].length;i++){const ch=CL[j][i];if(ch==='.')continue;c.fillStyle=ch==='S'?cs:cw;c.fillRect(Math.round(x+i*q),y+j*q,q,q);}
    });
    c.fillStyle=ph===1?'#e7c9a6':'#c9f0de';const hy=H-70;for(let x=0;x<W;x+=8){const h=Math.round(14+10*Math.sin((x+par*0.5)/60));c.fillRect(x,hy-h,8,h+80);}
    c.fillStyle=ph===1?'#d4ad8a':'#a8e6c8';for(let x=0;x<W;x+=8){const h=Math.round(6+8*Math.sin((x+par)/40+1));c.fillRect(x,H-40-h,8,h+60);}
  }
  return {id:1,name:'JELLY SKY',sem,TC,SP,brickAt,BG,flash:'#ff5a8a'};
})();

/* ---- world 2: moonlit forest ---- */
const T2=(function(){
  const sem={d:'#24140a',h:'#8a5a34',b:'#6a4224',e:'#3a9a46',E:'#f4ff8a',L:'#c9a46a',r:'#ff7a4a',
    k2:'#0b1020',k3:'#0b1020',a1:'#1c2e33',a2:'#0f1838',y:'#f4ff8a',pB:'#a6ea7c',V:'#ffa040',v:'#a6f3ff',Y:'#f4ff8a',q:'#f4ff8a',
    G:'#c99a5b',g:'#5a3a1e',pg:'rgba(244,233,176,.18)',pS:'#f4ff8a',pG:'#6fcf5a',pM:'#ffa040'};
  const TC=['rgba(255,160,64,.2)','rgba(255,160,64,.4)','rgba(255,200,120,.6)','#ffd08a'];
  const NP={o:'#1c2e33',b:'#557f7c',s:'#3d5f5d',h:'#7aa6a0',l:'#26403f',g:'#6fcf5a',G:'#a6ea7c',D:'#3a9a46'};
  function rock(kind){return S(NP,F(16,16,(x,y)=>{
    if(x===0||y===0||x===15||y===15)return 'o';
    if(kind==='T'){const dep=[3,4,3,5,4,3,4,6,4,3,5,4,3,4,5,3][x];if(y<dep)return y===1&&x%3===1?'G':'g';if(y===dep)return (x%2)?'D':'';}
    const seams=kind==='B'?[[7,'v'],[9,'h']]:kind==='C'?[[5,'h'],[10,'h'],[9,'v']]:[[8,'h'],[6,'v']];
    for(const [p,dir] of seams){if(dir==='h'&&y===p)return 'l';if(dir==='v'&&x===p&&(kind==='C'?y>10:y<(kind==='B'?16:8)))return 'l';}
    if(y===14||x===14)return 's';if(y===1||x===1)return 'h';
    if(hsh(x,y,kind.charCodeAt(0))%17===0)return 'h';
    return 'b';}));}
  const BALL={o:'#4a2208',c:'#7a4a22',C:'#a06a34',b:'#ffa040',l:'#ffd08a',s:'#d9701e',k:'#2a1205'};
  const SP=Object.assign({brickA:rock('A'),brickB:rock('B'),brickC:rock('C'),brickT:rock('T'),
    stone:S({o:'#3e2715',b:'#c99a5b',h:'#e3bd82',k:'#5a3a1e',n:'#d8d8d8'},F(16,16,(x,y)=>{
      if(y<2||y>13)return '';if(y===2||y===13||x===0||x===15)return 'o';
      if(y===7||y===8)return y===7?'k':'h';
      if((x===2||x===13)&&(y===4||y===10))return 'n';
      const cr=[[7,3],[8,4],[8,5],[7,6],[9,9],[8,10],[9,11],[9,12]];if(cr.some(p=>p[0]===x&&p[1]===y))return 'k';
      if(y===3||y===9)return 'h';return 'b';})),
    bomb:S({o:'#1e0f2a',b:'#4a2a63',h:'#6d3f8f',t:'#ff5fa2'},F(16,16,(x,y)=>{
      const blobs=[[5,9,4.2],[10,8,4.4],[8,12,3.6],[8,5,3.2]];let inn=false;
      for(const b of blobs){if(Math.hypot(x-b[0],y-b[1])<=b[2])inn=true;}
      const th=[[1,8],[0,9],[3,3],[2,2],[14,6],[15,5],[12,2],[13,1],[8,0],[8,1],[14,12],[15,13],[2,14],[1,15],[6,7],[11,10],[9,9],[4,11]];
      if(th.some(p=>p[0]===x&&p[1]===y))return 't';
      if(!inn)return '';
      let deep=false;for(const b of blobs){if(Math.hypot(x-b[0],y-b[1])<=b[2]-1)deep=true;}
      if(!deep)return 'o';return (x+y)%5===0?'h':'b';})),
    blue:S({o:'#0f3b52',c:'#3fd0e8',C:'#a6f3ff',w:'#ffffff',s:'#e8e2cf',S:'#b9b29a'},F(16,16,(x,y)=>{
      if(y<=9){const capW=y===0?5:y===1?6:y===2?7:8;const cx=7.5;if(Math.abs(x-cx)>capW)return '';
        if(Math.abs(x-cx)>capW-1||y===0||y===9)return 'o';
        if((x===4&&y===4)||(x===5&&y===4)||(x===10&&y===3)||(x===11&&y===3)||(x===7&&y===6)||(x===8&&y===6)||(x===2&&y===7)||(x===13&&y===7))return 'w';
        return y<=3?'C':'c';}
      if(x<5||x>10)return '';if(x===5||x===10||y===15)return 'o';return x===9?'S':'s';})),
    star:S({w:'#cfe8ff',k:'#3a3a1a',G:'#c4f04a',g:'#f4ff8a'},[
      '.........','.ww...ww.','wwww.wwww','.wwkkkww.','...kkk...','..GgggG..','.GgggggG.','.GgggggG.','..GgggG..','...GGG...']),
    ball:S(BALL,['....oo....','..oocCoo..','.ocCcCcCo.','oCcCcCcCco','oooooooooo','obllbbbbso','oblkbbkbso','.obbbbbso.','.oobsssoo.','...oooo...']),
    ballSq:S(BALL,['.....oo.....','..oocCcCoo..','.oCcCcCcCco.','oooooooooooo','obllbbbbbbso','oblkbbbbkbso','.oobbssssoo.','...oooooo...']),
    ballSt:S(BALL,['...oo...','..oCco..','.oCcCco.','oCcCcCco','oooooooo','obllbbso','oblkbkso','obbbbbso','obbbbbso','obbbbsso','.obssso.','..oooo..'])
  },SHARED);
  function brickAt(x,y,s){if(!solidAt(s,x,y-1))return 'brickT';const k=hsh(x,y)%11;return k<6?'brickA':k<9?'brickB':'brickC';}
  const SKY=['#141a3a','#171e46','#1b2452','#202b5e','#26326a','#2c3a76'];
  function BG(c,W,H,cam,TS,ph,now){
    const n=SKY.length;for(let i=0;i<n;i++)pxRect(c,0,Math.floor(H*i/n),W,Math.ceil(H/n)+1,SKY[i]);
    const par=cam*TS;
    for(let i=0;i<70;i++){const h=hsh(i,7,3),x=((h%997)/997*W*1.3-par*0.05+W*2)%(W*1.3)-W*0.15,y=(((h>>10)%991)/991)*H*0.7;const tw=((now/600+i)|0)%9===0;
      c.fillStyle=tw?'#ffffff':i%3?'#9aa6d6':'#f4e9b0';const z=tw?3:2;c.fillRect(Math.round(x),Math.round(y),z,z);}
    // the moon grows over the world: a crescent, then half, then full
    const mx=Math.round(W*0.76-par*0.02),my=Math.round(H*0.15),R=26;
    for(let y=-R;y<=R;y+=3)for(let x=-R;x<=R;x+=3){const d=Math.hypot(x,y);if(d>R)continue;
      const lit=ph===2?true:ph===1?x>=0:Math.hypot(x+R*0.55,y-2)>R*0.9;
      c.fillStyle=!lit?'#2f3b70':d>R-3?'#d9cc8a':(Math.hypot(x+8,y+6)<7||Math.hypot(x-9,y+3)<5||Math.hypot(x-2,y-11)<4)?'#e2d595':'#f4e9b0';c.fillRect(mx+x,my+y,3,3);}
    const pine=(base,col,sp,ht,off)=>{c.fillStyle=col;for(let k=-1;k<W/sp+2;k++){const x0=Math.round(((k*sp-par*off)%(sp*1e3)+sp*1e3)%(W+sp*2)-sp);const hh=ht*(0.7+((hsh(k,3,1)%30)/100));
        for(let j=0;j<hh;j+=4){const w=Math.round((j/hh)*sp*0.45);c.fillRect(x0-w,base-hh+j,w*2+4,4);}c.fillRect(x0-2,base-4,8,H);}};
    c.fillStyle='#1a2448';c.fillRect(0,H*0.78,W,H);
    pine(Math.round(H*0.8),'#1a2448',46,110,0.12);
    c.fillStyle='#121a36';c.fillRect(0,H*0.9,W,H);pine(Math.round(H*0.92),'#121a36',38,90,0.3);
  }
  return {id:2,name:'MOON FOREST',sem,TC,SP,brickAt,BG,flash:'#ff5fa2'};
})();
T1.SP.cloud=S({o:'#3f78b0',w:'#ffffff',s:'#bfe0f7'},F(16,16,(x,y)=>{
  if(y>8)return '';const bumps=[[3,4,3.4],[8,3,4],[12,4.5,3.2]];let inn=y>=4&&y<=8&&x>=1&&x<=14;
  for(const b of bumps)if(Math.hypot(x-b[0],y-b[1])<=b[2])inn=true;if(!inn)return '';
  let edge=y===8||x===0||x===15;for(const [dx,dy] of [[1,0],[-1,0],[0,-1]]){const xx=x+dx,yy=y+dy;let i2=yy>=4&&yy<=8&&xx>=1&&xx<=14;for(const b of bumps)if(Math.hypot(xx-b[0],yy-b[1])<=b[2])i2=true;if(!i2)edge=true;}
  return edge?'o':y>=7?'s':'w';}));
T2.SP.cloud=S({o:'#24140a',b:'#7a5232',h:'#a6764a',g:'#6fcf5a',G:'#3a9a46'},F(16,16,(x,y)=>{
  if(y===0||y===1)return (x%4===1||x%4===2)?(y===0?'G':'g'):'';if(y===2)return 'o';if(y===3||y===4)return y===3?'h':'b';if(y===5)return 'o';return '';}));
T1.wind='rgba(63,120,176,.55)';T2.wind='rgba(244,255,138,.5)';
const THEMES={1:T1,2:T2};
let TH=T1,SP=T1.SP,TC=T1.TC,thPh=0;
/* which world and which of its three looks (every 5 stages) a stage index has; -1 is today's stage */
function themeOf(i){if(i<0)return {w:(((dayIdx%2)+2)%2)+1,p:((dayIdx%3)+3)%3};const n=i+1;return {w:TT.world(n),p:Math.floor(((n-1)%15)/5)};}
function setTheme(w,p){
  const t=THEMES[w]||T1;thPh=p||0;
  if(t!==TH){TH=t;SP=t.SP;TC=t.TC;for(const k in spCache)delete spCache[k];if(typeof terrainCache!=='undefined')terrainCache.clear();}
  Object.assign(PC,t.sem);document.body.dataset.th=String(t.id);document.body.dataset.ph=String(thPh);
  if(typeof bgmTheme==='function')bgmTheme(t.id);
}
function BG(c,W,H,cam,TS,now){TH.BG(c,W,H,cam,TS,thPh,now);}

const spCache={};
function spr(name){
  let c=spCache[name];if(c)return c;
  const rows=SP[name],h=rows.length,w=rows[0].length;
  c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const ch=rows[j][i];if(ch!=='.'){x.fillStyle=PC[ch];x.fillRect(i,j,1,1);}}
  return spCache[name]=c;
}


function blit(c,name,x,y,u){const s=spr(name);c.drawImage(s,Math.round(x),Math.round(y),Math.round(s.width*u),Math.round(s.height*u));}
/* bricks pick one of three hand-drawn looks by position, so the wall never repeats evenly */
const terrainCache=new Map();
function terrain(s,T){
  const td=Math.min(dpr,2);
  let key=TH.id+'|'+T+'|';for(let y=0;y<s.H;y++){for(let x=0;x<s.W;x++){const ch=s.m[y][x];key+='#AB-'.indexOf(ch)>=0?ch:'.';}}
  let oc=terrainCache.get(key);if(oc)return oc;
  if(terrainCache.size>6)terrainCache.clear();
  oc=document.createElement('canvas');oc.width=Math.ceil(s.W*T*td);oc.height=Math.ceil((s.H*T+2)*td);oc.td=td;
  const c=oc.getContext('2d');c.imageSmoothingEnabled=false;
  const u=T*td/16;
  for(let y=0;y<s.H;y++)for(let x=0;x<s.W;x++){
    const ch=s.m[y][x],px=Math.round(x*T*td),py=Math.round(y*T*td),pw=Math.round((x+1)*T*td)-px,ph=Math.round((y+1)*T*td)-py;
    const nm=ch==='-'?'cloud':ch==='#'?TH.brickAt(x,y,s):ch==='A'?'bomb':ch==='B'?'blue':null;
    if(nm)c.drawImage(spr(nm),px,py,pw,ph);
  }
  terrainCache.set(key,oc);return oc;
}

/* moving tiles: cracked stone, springs, arrow blocks */
function drawDyn(c,s,T,ox,oy,now){
  const y0=Math.max(0,Math.floor(-oy/T)-1),y1=Math.min(s.H-1,Math.ceil((H-oy)/T)+1);
  const u=T/16,q=Math.max(1,Math.round(u)),R=Math.round;
  const xa=Math.max(0,Math.floor(-ox/T)-1),xb=Math.min(s.W-1,Math.ceil((W-ox)/T)+1);
  c.imageSmoothingEnabled=false;
  for(let y=y0;y<=y1;y++)for(let x=xa;x<=xb;x++){
    const ch=s.m[y][x];if(ch!=='x'&&ch!=='^'&&ch!=='>'&&ch!=='<'&&ch!=='J'&&ch!=='F'&&ch!=='f'&&ch!=='H'&&ch!=='O'&&ch!=='U')continue;
    const px=R(ox+x*T),py=R(oy+y*T),k=x+','+y;
    if(ch==='H'){const p=s.spr[k]!=null?s.spr[k]/0.18:0,dy=p>0?R(2*u):0;c.drawImage(spr('honey'),px-(dy>>1),py+dy,R(T)+dy,R(T)-dy);continue;}
    if(ch==='O'){const cd=s.spr['b'+k];if(cd){if(cd<0.5&&Math.floor(now/90)%2)c.drawImage(spr('bubblePop'),px,py,R(T),R(T));continue;}const bob=RM?0:Math.round(Math.sin(now/300+x)*u);c.drawImage(spr('bubble'),px,py+bob,R(T),R(T));continue;}
    if(ch==='U'){c.fillStyle=TH.wind;const ph=RM?0:(now/120)%4;for(let i=0;i<4;i++){const yy=py+R(((i*4+16-ph*4)%16)*u),xx=px+R((3+(i%2)*6)*u);c.fillRect(xx,yy,R(2*u),R(4*u));}continue;}
    if(ch==='J'){const p=s.spr[k]!=null?s.spr[k]/0.18:0,dy=p>0?R((p>0.5?3:1)*u):0;c.drawImage(spr('jelly'),px-(dy>>1),py+dy,R(T)+dy,R(T)-dy);continue;}
    if(ch==='F'){const ph=s.t%K.FP,warn=ph>K.FON-0.4&&!RM&&Math.floor(now/90)%2;c.drawImage(spr(warn?'flyDim':'fly'),px,py,R(T),R(T));continue;}
    if(ch==='f'){c.drawImage(spr('flyOff'),px,py,R(T),R(T));continue;}
    if(ch==='x'){
      const b=s.brk[k];
      if(b!=null){const f=Math.floor(now/40)%2;if(b<K.BREAK*0.45&&f)continue;c.drawImage(spr('stone'),px+(f?q:-q),py,R(T),R(T));}
      else c.drawImage(spr('stone'),px,py,R(T),R(T));
    }else if(ch==='^'){
      const p=s.spr[k]!=null?s.spr[k]/0.18:0,ext=p>0?(p>0.5?2:4)*q:0;
      c.fillStyle=PC.d;c.fillRect(px,py+R(10*u),R(T),R(6*u));
      c.fillStyle=PC.e;c.fillRect(px+q,py+R(10*u)+q,R(T)-2*q,R(6*u)-2*q);
      c.fillStyle=PC.E;c.fillRect(px+q,py+R(10*u)+q,R(T)-2*q,q);
      const top=py+R(4*u)-ext,bot=py+R(10*u);
      c.fillStyle=PC.L;for(let yy=top+3*q,i=0;yy<bot;yy+=q,i++){const o=(i>>1)%2?R(9*u):R(5*u);c.fillRect(px+o,yy,2*q,q);}
      c.fillStyle=PC.d;c.fillRect(px+R(2*u),top,R(12*u),R(3*u));
      c.fillStyle=PC.r;c.fillRect(px+R(2*u)+q,top+q,R(12*u)-2*q,R(3*u)-2*q);
    }else{
      const d=ch==='>'?1:-1,f=RM?0:Math.floor(now/160)%2;
      c.fillStyle=PC.a1;c.fillRect(px,py,R(T),R(T));
      c.fillStyle=PC.a2;c.fillRect(px+q,py+q,R(T)-2*q,R(T)-2*q);
      c.fillStyle=PC.y;
      for(let n=0;n<2;n++){const cx=px+R(T/2)+d*R((n*6-3+f)*u);for(let i=0;i<4;i++)c.fillRect(cx-d*i*q-(d<0?q:0),py+R(T/2)-R((4-i)*u),q,R((4-i)*2*u));}
    }
  }
}
function drawStars(c,s,T,ox,oy,now){
  const u=T/16,q=Math.max(1,Math.round(u));c.imageSmoothingEnabled=false;
  for(const t of s.stars){
    if(t.got)continue;
    const bob=RM?0:(Math.floor(now/420+t.x)%2)*q;
    const x=ox+t.x*T-4.5*u,y=oy+t.y*T-5*u+bob;
    blit(c,'star',x,y,u);
    if(!RM&&Math.floor(now/140+t.x*3)%13===0){c.fillStyle=PC.W;c.fillRect(Math.round(x+8*u),Math.round(y),q,q);}
  }
}
/* the ball: a hand-drawn pixel ball with a short dotted trail, squashed for a moment on each bounce */
function drawBall(c,s,T,ox,oy,now){
  const v=vis(s),u=T/16,q=Math.max(1,Math.round(u)),R=Math.round,bx=ox+s.x*T,by=oy+s.y*T;
  const tc=TC;
  for(let i=0;i<v.trail.length;i++){const p=v.trail[i],k=Math.min(3,Math.floor(i*4/v.trail.length)),sz=(s.dash?3:2)*q;c.fillStyle=tc[k];c.fillRect(R(ox+p[0]*T)-(sz>>1),R(oy+p[1]*T)-(sz>>1),sz,sz);}
  c.imageSmoothingEnabled=false;
  const pop=v.spawn<1&&Math.floor(v.spawn*8)%2===1;if(pop)return;
  if(s.dash){blit(c,'ballSq',bx-6*u,by-4*u,u);return;}
  if(v.bt<0.05)blit(c,'ballSq',bx-6*u,by+5*u-8*u,u);
  else if(v.bt<0.13&&s.vy<0)blit(c,'ballSt',bx-4*u,by-6*u,u);
  else blit(c,'ball',bx-5*u,by-5*u,u);
}
/* the exit: a doorway in the wall with EXIT above it */
function drawGoal(c,s,T,ox,oy,now){
  if(!s.goal)return;
  const R=Math.round,u=T/16,q=Math.max(1,R(u)),x=R(ox+(s.goal.x-0.5)*T),y1=R(oy+(s.goal.y+0.5)*T),h=R(T*1.55),y0=y1-h,w=R(T);
  c.fillStyle=PC.d;c.fillRect(x-q,y0-q,w+2*q,h+q);
  c.fillStyle=PC.h;c.fillRect(x,y0,w,h);
  c.fillStyle=PC.b;c.fillRect(x+q,y0+q,w-2*q,h-q);
  c.fillStyle=PC.k2;c.fillRect(x+3*q,y0+3*q,w-6*q,h-3*q);
  c.fillStyle=PC.e;c.fillRect(x+3*q,y1-2*q,w-6*q,2*q);
  const f=RM?0:Math.floor(now/300)%2,ax=x+R(w/2),ay=y0+R(h*0.35)+f*q;
  c.fillStyle=PC.E;
  for(let i=0;i<4;i++)c.fillRect(ax-(i+1)*q,ay+i*q,(i+1)*2*q,q);
  c.fillRect(ax-q,ay+4*q,2*q,R(h*0.22));
  const fs=Math.max(8,R(u*8/q)*q);c.font=fs+'px '+PXF;c.textAlign='center';c.textBaseline='alphabetic';
  c.fillStyle=PC.k3;c.fillText('EXIT',ax+q,y0-2*q+q);c.fillStyle=PC.E;c.fillText('EXIT',ax,y0-2*q);
}
function drawWorld(s,T,ox,oy,now,pa){
  const tr=terrain(s,T),td=tr.td||dpr;
  const sy0=Math.max(0,-oy),sy1=Math.min(s.H*T+2,H-oy),sx0=Math.max(0,-ox),sx1=Math.min(s.W*T,W-ox);
  g.imageSmoothingEnabled=false;
  if(sy1>sy0&&sx1>sx0)g.drawImage(tr,sx0*td,sy0*td,(sx1-sx0)*td,(sy1-sy0)*td,ox+sx0,oy+sy0,sx1-sx0,sy1-sy0);
  drawGoal(g,s,T,ox,oy,now);
  drawDyn(g,s,T,ox,oy,now);
  drawStars(g,s,T,ox,oy,now);
  if(!s.dead)drawBall(g,s,T,ox,oy,now);
  drawParts(g,pa,T,ox,oy);
}
/* particles are small squares; they blink out instead of fading */
function drawParts(c,arr,T,ox,oy){
  const u=T/16,q=Math.max(1,Math.round(u));
  for(const p of arr){
    if(p.l<p.m*0.3&&Math.floor(p.l*30)%2)continue;
    const x=Math.round(ox+p.x*T),y=Math.round(oy+p.y*T);
    if(p.k==='text'){c.font=Math.max(8,Math.round(u*8/q)*q)+'px '+PXF;c.textAlign='center';c.fillStyle='#000';c.fillText(p.t,x+q,y+q);c.fillStyle=p.c;c.fillText(p.t,x,y);continue;}
    const sz=Math.max(q,Math.round(T*p.s/q)*q);c.fillStyle=p.c;c.fillRect(x-(sz>>1),y-(sz>>1),sz,sz);
  }
}
function add(arr,o){arr.push(Object.assign({vx:0,vy:0,l:0.5,m:0.5,s:0.08,k:'sq',gr:6},o));}
function burst(arr,x,y,n,o){for(let i=0;i<n;i++){const a=Math.random()*6.28,v=(o.sp||3)*(0.35+Math.random());const l=(o.l||0.5)*(0.6+Math.random()*0.6);add(arr,Object.assign({},o,{k:'sq',x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(o.up||1),l,m:l,s:o.s||0.08}));}}
function confetti(n){}

/* events: sound, particles, squash, shake */
function tally(s){if(s.hidN==null){s.hidN=0;s.hidGot=0;s.blueN=0;s.ringN=0;for(const p of s.stars){let h=false;for(let k=1;k<=3;k++)if(/[#=xA^BWJFH-]/.test(TT.tile(s,Math.floor(p.x),Math.floor(p.y)-k)))h=true;p.hid=h;if(h)s.hidN++;}}
  for(const e of s.ev){if(e==='jelly')s.jelN=(s.jelN||0)+1;if(e==='bubble')s.bubN=(s.bubN||0)+1;if(e==='honey')s.honN=(s.honN||0)+1;if(e==='blue')s.blueN++;else if(e==='dash')s.ringN++;}
  for(const p of s.stars)if(p.got&&p.hid&&!p.cnt){p.cnt=1;s.hidGot++;}}
function handle(s,pa,live){
  const v=vis(s);if(live)tally(s);
  for(const e of s.ev){
    if(live){if(e==='star')SFX.star(s.got);else SFX[e]&&SFX[e]();buzz(e);}
    if(e==='bounce'){v.bt=0;burst(pa,s.x,s.y+K.R,2,{c:PC.pB,sp:1.2,up:0.2,s:0.07,l:0.2,gr:0});}
    else if(e==='bubble'){v.bt=0;burst(pa,s.x,s.y,8,{c:'#bfe9ff',sp:3,s:0.08,l:0.35,gr:0});}
    else if(e==='honey'){v.bt=0;burst(pa,s.x,s.y+K.R,3,{c:'#f0a52a',sp:1,up:0.2,s:0.07,l:0.25,gr:4});}
    else if(e==='jelly'){v.bt=0;burst(pa,s.x,s.y+K.R,8,{c:'#ff6f9a',sp:4,s:0.09,l:0.4});if(live)shake=Math.max(shake,2);}
    else if(e==='spring'){v.bt=0;burst(pa,s.x,s.y+K.R,8,{c:PC.r,sp:4,s:0.09,l:0.4});if(live)shake=Math.max(shake,3);}
    else if(e==='blue'){v.bt=0;burst(pa,s.x,s.y+K.R,6,{c:PC.v,sp:3,up:0,s:0.08,l:0.35,gr:0});if(live)shake=Math.max(shake,2);}
    else if(e==='star'){burst(pa,s.x,s.y,8,{c:PC.Y,sp:4,s:0.09,l:0.45});add(pa,{k:'text',t:'+100',x:s.x,y:s.y-0.6,vy:-1.4,c:PC.q,l:0.6,m:0.6,gr:0});
      if(live){const el=$('iStar');el.classList.add('bump');setTimeout(()=>el.classList.remove('bump'),160);}}
    else if(e==='dash'){burst(pa,s.x,s.y,6,{c:PC.y,sp:3,up:0,s:0.08,l:0.3,gr:0});if(live)shake=Math.max(shake,2);}
    else if(e==='wall'){burst(pa,s.x+(s.vx>=0?0.3:-0.3),s.y,5,{c:PC.pB,sp:1.8,s:0.08,l:0.3,gr:0});if(live)shake=Math.max(shake,4);}
    else if(e==='die'){
      const y=Math.min(s.y,s.H-0.4);
      burst(pa,s.x,y,14,{c:PC.V,sp:6,s:0.1,l:0.8,gr:16,up:3});burst(pa,s.x,y,8,{c:PC.r,sp:5,s:0.1,l:0.6});
      if(live){flash=1;shake=8;deadT=0.6;TTLog.ev('stage_fail',{stage:cur<0?0:cur+1,t:+s.t.toFixed(2),reason:s.y>s.H?'fall':'bomb',speed:spd(),row:+Math.max(0,Math.min(1,s.pk||0)).toFixed(2),got:s.got,total:s.stars.length,blue:s.blueN||0,ring:s.ringN||0,hid:s.hidGot||0,hidN:s.hidN||0});}
    }else if(e==='win'){
      burst(pa,s.x,s.y,18,{c:PC.E,sp:5,s:0.1,l:0.7});burst(pa,s.x,s.y,10,{c:PC.Y,sp:4,s:0.09,l:0.6});
      if(live){winT=0.6;shake=Math.max(shake,2);}
    }
  }
  s.ev.length=0;
  for(const k in v.prevBrk){if(!(k in s.brk)){const p=k.split(',');burst(pa,+p[0]+0.5,+p[1]+0.5,8,{c:Math.random()<0.5?PC.G:PC.g,sp:3,s:0.12,l:0.8,gr:18,up:1});}}
  v.prevBrk=Object.assign({},s.brk);
}
function animVis(s,dt){
  const v=vis(s);
  v.bt=(v.bt==null?1:v.bt)+dt;
  if(v.spawn<1)v.spawn=Math.min(1,v.spawn+dt*2.5);
  v.tt=(v.tt||0)+dt;
  if(v.tt>=0.025){v.tt=0;if(s.play||s.win){v.trail.push([s.x,s.y]);if(v.trail.length>(s.dash?10:6))v.trail.shift();}}
  if(!s.dash&&v.trail.length>6)v.trail.shift();
}
function stepParts(arr,dt){for(const p of arr){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.gr*dt;p.vx*=1-1.5*dt;p.l-=dt;}return arr.filter(p=>p.l>0);}

/* layout and camera */
let TS=32,OX=0,OY=0,VT=0,VH=0,cam=0,camSnap=true,deco=null;
function layoutGame(s){
  VT=$('hud').getBoundingClientRect().bottom+2;const bot=H-$('pads').getBoundingClientRect().top+6;
  VH=Math.max(120,H-VT-bot);
  const cols=Math.min(s.W,W>H*1.1?22:9);
  TS=Math.max(10,Math.floor(Math.min(VH/s.H,(W-8)/cols)));
  OY=Math.round(VT+(VH-s.H*TS)/2);
}
function camTarget(s){
  const vis=W/TS;if(s.W<=vis)return -(vis-s.W)/2;
  const t=s.x-vis*0.5+(s.vx/K.MAXV)*vis*0.12;
  return Math.max(0,Math.min(s.W-vis,t));
}
function moveCam(s,dt){
  layoutGame(s);const t=camTarget(s);
  if(camSnap){cam=t;camSnap=false;}else cam+=(t-cam)*Math.min(1,dt*5);
  OX=Math.round(-cam*TS);
}

function drawGameSky(s,now){BG(g,W,H,cam,TS,now);}
function drawProgress(s){
  const y=Math.round(OY+s.H*TS+12),x0=18,x1=W-18;if(y>H-90||x1-x0<80)return;
  const px=v=>Math.round(x0+(x1-x0)*v/s.W);
  g.fillStyle=PC.pg;g.fillRect(x0,y-2,x1-x0,4);
  for(const t of s.stars)if(!t.got){g.fillStyle=PC.pS;g.fillRect(px(t.x)-3,y-3,6,6);}
  if(s.goal){g.fillStyle=PC.pG;g.fillRect(px(s.goal.x)-3,y-6,6,12);}
  g.fillStyle=PC.pM;g.fillRect(px(s.x)-4,y-4,8,8);
}
function drawSky(now){BG(g,W,H,0,32,now||0);}

/* loop */
function frame(ts){
  try{tick(ts);}catch(e){if(!frame.err){frame.err=1;console.error(e);}}
  requestAnimationFrame(frame);
}
function tick(ts){
  const dt=Math.min(0.1,(ts-(last||ts))/1000);last=ts;
  if(st&&(scr==='game'||scr==='clear')){
    const d=scr==='game'?dirNow():0;
    $('pL').classList.toggle('on',d<0);$('pR').classList.toggle('on',d>0);
    if(st.play){
      acc+=dt*SPD[spd()];
      while(acc>=DT){if(d!==rec.dir){rec.d.push([rec.ticks,d]);rec.dir=d;}TT.step(st,DT,d);rec.ticks++;acc-=DT;if(!st.play)break;}
      st.pk=Math.max(st.pk||0,(st.def.dir<0?st.W-st.x:st.x)/st.W);
      if(st.started)$('hint').style.opacity=0;
    }else acc=0;
    handle(st,parts,true);animVis(st,dt);moveCam(st,dt);
    if(deadT>0){deadT-=dt;if(deadT<=0){deaths++;retry();}}
    if(winT>0){winT-=dt;if(winT<=0)showClear();}
    hud();
  }
  parts=stepParts(parts,dt);
  for(const p of conf){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx+=Math.sin(ts/300+p.ph)*30*dt;p.r+=p.vr*dt;p.l-=dt;}
  conf=conf.filter(p=>p.l>0&&p.y<H+20);
  if(cnt){cnt.t=Math.min(1,cnt.t+dt/0.7);const e=1-Math.pow(1-cnt.t,3);$('ctime').textContent=(cnt.to*e).toFixed(2);if(cnt.t>=1)cnt=null;}
  flash=Math.max(0,flash-dt*3.5);shake=shake*Math.pow(0.0008,dt);if(shake<0.2)shake=0;
  if(ts-coinAt>250){coinAt=ts;coinUI();if(autoAt&&scr==='clear')$('bNext').textContent='NEXT '+Math.max(1,Math.ceil((autoAt-performance.now())/1000));}
  draw(ts);
}
function draw(now){
  g.setTransform(dpr,0,0,dpr,0,0);
  if(!st){drawSky(now,0.5);return;}
  {
    if(camSnap)moveCam(st,0);
    drawGameSky(st,now);
    const sx=shake&&!RM?Math.round((Math.random()-0.5)*2*shake):0,sy=shake&&!RM?Math.round((Math.random()-0.5)*2*shake):0;
    g.save();g.translate(sx,sy);
    drawWorld(st,TS,OX,OY,now,parts);
    g.restore();
    drawProgress(st);
  }
  for(const p of conf){g.save();g.globalAlpha=Math.min(1,p.l);g.translate(p.x,p.y);g.rotate(p.r);g.scale(1,Math.cos(p.r*1.7));g.fillStyle=p.c;g.fillRect(-p.w/2,-p.h/2,p.w,p.h);g.restore();}
  if(flash>0.6){g.fillStyle=TH.flash;g.globalAlpha=0.28;g.fillRect(0,0,W,H);g.globalAlpha=1;}
}

/* boot, and keep the screen across a reload of the page */
function boot(data){
  if(JBNet.Toss.real)document.body.classList.add('toss');
  {const th=themeOf(curIdx());setTheme(th.w,th.p);}
  resize();buildMenu();coinUI();
  if(data&&data.scr==='game'&&typeof data.cur==='number'&&data.cur>=-1)start(data.cur);
  else home();
  requestAnimationFrame(frame);
}
if(JBNet.cfg.devTools)window.__JB={show(m,bx,by,trail,stage,got,th){closeAll();['clear','mui','home'].forEach(id=>$(id).classList.remove('show'));cur=stage-1;const t=th||themeOf(cur);setTheme(t.w,t.p);st=TT.load({n:'preview',m,bot:10,dir:1});const v=vis(st);v.spawn=1;v.bt=1;v.trail=trail||[];st.x=bx;st.y=by;st.vx=3;st.vy=-2;st.play=false;st.started=true;for(let k=0;k<(got||0);k++){st.stars[k].got=true;st.got++;}parts=[];deadT=0;winT=0;scr='game';camSnap=true;$('sn').textContent='STAGE '+stage;hud();},
  theme(w,p){setTheme(w,p);},start(i){start(i,true);},state(){return {scr,cur,th:TH.id,ph:thPh};}};
const hot=window.claude&&window.claude.hot;
if(hot&&hot.snapshot)hot.snapshot(()=>({scr:(scr==='game'||scr==='menu')&&st&&st.play&&!st.win?'game':'menu',cur}));
if(hot&&hot.ready)hot.ready(boot);else boot((hot&&hot.data)||{});
}
