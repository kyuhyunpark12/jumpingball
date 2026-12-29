
/* 점핑볼 play log: local buffer + pluggable sender. No external endpoint. */
var TTLog=(function(){
  var KEY='tongtong-log-v1',SK='tongtong-sess-v1',UK='tongtong-uid',CAP=5000,GAP=30*60*1000;
  var ls=null;try{ls=window.localStorage;ls.getItem(KEY);}catch(e){ls=null;}
  function rd(k,d){try{var v=ls&&ls.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
  function wr(k,v){try{ls&&ls.setItem(k,JSON.stringify(v));}catch(e){}}
  function rid(){return Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);}
  var buf=rd(KEY,null)||{sent:0,ev:[],tries:{}};if(!buf.tries)buf.tries={};
  var uid=null,isNew=false;try{uid=ls&&ls.getItem(UK);}catch(e){}
  if(!uid){uid='u_'+rid();isNew=true;try{ls&&ls.setItem(UK,uid);}catch(e){}}
  var sess=null,visT=Date.now(),sender=null,timer=null;
  function save(){if(buf.ev.length>CAP){var cut=buf.ev.length-CAP;buf.ev=buf.ev.slice(cut);buf.sent=Math.max(0,buf.sent-cut);}wr(KEY,buf);}
  function push(e,p,at){
    buf.n=(buf.n||0)+1;var o={e:e,ts:at||Date.now(),uid:uid,sid:sess?sess.sid:null,eid:uid+'-'+buf.n};
    if(p)for(var k in p)if(p[k]!==undefined)o[k]=p[k];
    buf.ev.push(o);save();return o;
  }
  function touch(){if(!sess)return;var n=Date.now();if(document.visibilityState!=='hidden'){sess.active+=n-visT;visT=n;}sess.last=n;wr(SK,sess);}
  function endSess(s){push('session_end',{dur:Math.max(0,s.last-s.start),active:Math.round(s.active)},s.last);}
  function newSess(){sess={sid:'s_'+rid(),start:Date.now(),last:Date.now(),active:0};visT=Date.now();wr(SK,sess);push('session_start',{new:isNew});isNew=false;}
  function begin(){
    var old=rd(SK,null);
    if(old&&old.sid&&Date.now()-old.last<GAP){sess=old;visT=Date.now();}
    else{if(old&&old.sid){sess=old;endSess(old);}newSess();}
  }
  begin();
  setInterval(touch,15000);
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='hidden'){if(sess){sess.active+=Date.now()-visT;visT=Date.now();}touch();push('session_pause',{dur:sess.last-sess.start,active:Math.round(sess.active)});flush();}
    else{if(Date.now()-sess.last>=GAP){endSess(sess);newSess();}visT=Date.now();}
  });
  addEventListener('pagehide',function(){touch();flush();});
  var busy=false;
  function flush(){
    if(!sender||busy||buf.sent>=buf.ev.length)return;
    var batch=buf.ev.slice(buf.sent),to=buf.ev.length;busy=true;
    try{Promise.resolve(sender(batch)).then(function(ok){busy=false;if(ok!==false){buf.sent=Math.min(to,buf.ev.length);save();}},function(){busy=false;});}catch(e){busy=false;}
  }
  return {
    uid:uid,
    /* log one event; stage_start gets a per-stage try counter */
    ev:function(e,p){try{touch();if(e==='stage_start'&&p){var k=String(p.stage);buf.tries[k]=(buf.tries[k]||0)+1;p.try=buf.tries[k];}return push(e,p);}catch(err){}},
    /* plug in a sender: fn(batch) -> Promise<boolean>; e.g. Analytics.log or your own backend */
    setSender:function(fn){sender=fn;clearInterval(timer);if(fn)timer=setInterval(flush,10000);flush();},
    flush:flush,
    all:function(){return buf.ev.slice();},
    count:function(){return buf.ev.length;},
    exportJSON:function(){touch();return JSON.stringify({app:'tongtong',v:1,at:Date.now(),events:buf.ev});},
    clear:function(){buf={sent:0,ev:[],tries:{}};save();}
  };
})();
