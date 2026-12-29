
/* 점핑볼 connections: settings, the Apps in Toss adapter (real SDK in the app, a stand-in in the web prototype)
   and the client for our ranking server. With no server address set, the game keeps working on its own. */
var JBNet=(function(){
  /* fill these from the Apps in Toss console before release; nothing here is a secret */
  var CFG={
    apiBase:'',                          // e.g. https://jumpingball-api.<account>.workers.dev  (empty: no server, sample ranking)
    adGroupId:'TODO-AD_GROUP_ID',        // console: rewarded ad group id
    inviteModuleId:'TODO-INVITE_MODULE_ID', // console: share reward module id (UUID)
    inviteDailyMax:5,                    // coins from invites per day
    appVersion:'0.9.5',
    devTools:true                        // test buttons in settings (coins 0/5, next stage); off in the Toss app build
  };
  try{var o=window.JB_CONFIG;if(o)for(var k in o)CFG[k]=o[k];}catch(e){}
  // local testing only: ?api=http://127.0.0.1:8787 works on localhost or a file, never on a real host
  try{var qa=new URLSearchParams(location.search).get('api');if(qa&&/^(localhost|127\.0\.0\.1|)$/.test(location.hostname))CFG.apiBase=qa.replace(/\/$/,'');}catch(e){}

  function rd(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}}
  function wr(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
  var os=/iPhone|iPad|iPod/.test(navigator.userAgent)?'ios':/Android/.test(navigator.userAgent)?'android':'web';

  /* ---- Apps in Toss adapter. The app build sets window.AppsInTossSDK to the @apps-in-toss/web-framework module. ---- */
  var SDK=window.AppsInTossSDK||null;
  var adReady=false,adLoading=false,adFails=0,adRetryT=0;
  function sup(f){try{return !!(f&&(!f.isSupported||f.isSupported()));}catch(e){return false;}}
  function idSet(v){return typeof v==='string'&&v.length>0&&!/^TODO/.test(v);}
  var Toss={
    real:!!SDK,
    /* game-scoped user hash (Toss 5.232.0+); null when it can't be had */
    userKey:function(){
      if(!SDK)return Promise.resolve('mock-'+(window.TTLog?TTLog.uid:'anon'));
      if(!SDK.getUserKeyForGame)return Promise.resolve(null);
      return Promise.resolve().then(function(){return SDK.getUserKeyForGame();}).then(function(r){return r&&typeof r==='object'&&r.type==='HASH'?r.hash:null;},function(){return null;});
    },
    adOk:function(){return !!SDK&&idSet(CFG.adGroupId)&&sup(SDK.loadFullScreenAd)&&sup(SDK.showFullScreenAd);},
    // the coin popup shows a way to get coins only where it works: in Toss once the console id is set, on the web the mock
    adOn:function(){return Toss.real?Toss.adOk():true;},
    inviteOn:function(){return Toss.real?Toss.inviteOk():true;},
    loadAd:function(){
      if(!Toss.adOk()||adReady||adLoading)return;adLoading=true;
      // a failed load is tried again later, 15 s then 30, 60, 120, and at most 4 times in a row
      var off=null;function fail(){adLoading=false;try{off&&off();}catch(e){}adFails++;if(adFails<=4){clearTimeout(adRetryT);adRetryT=setTimeout(Toss.loadAd,15000*Math.pow(2,adFails-1));}}
      try{off=SDK.loadFullScreenAd({options:{adGroupId:CFG.adGroupId},
        onEvent:function(e){if(e&&e.type==='loaded'){adReady=true;adLoading=false;adFails=0;off&&off();}},
        onError:fail});}catch(e){fail();}
    },
    /* shows a rewarded ad. onEarned runs once, only on userEarnedReward; onEnd({rewarded, reason}) runs once at the end */
    showAd:function(onEarned,onEnd){
      var done=false,earned=false,off=null;
      function end(reason){if(done)return;done=true;try{off&&off();}catch(e){}adReady=false;Toss.loadAd();onEnd&&onEnd({rewarded:earned,reason:reason});}
      if(!Toss.adOk())return end('unsupported');
      if(!adReady){Toss.loadAd();return end('not_ready');}
      try{off=SDK.showFullScreenAd({options:{adGroupId:CFG.adGroupId},
        onEvent:function(e){var t=e&&e.type;if(t==='userEarnedReward'){if(!earned){earned=true;onEarned&&onEarned(e.data||{});}}else if(t==='dismissed')end(earned?'done':'closed');else if(t==='failedToShow')end('fail');},
        onError:function(){end('error');}});}catch(e){end('error');}
    },
    adReady:function(){return adReady;},
    /* a short vibration; phones or Toss versions without it are skipped quietly */
    haptic:function(type){
      if(!SDK)return;
      try{var D=SDK.Device,f=D&&D.triggerHaptic?function(o){return D.triggerHaptic(o);}:SDK.generateHapticFeedback;
        if(f)Promise.resolve(f({type:type})).catch(function(){});}catch(e){}
    },
    /* the Android back key, through Toss's backEvent; the listener is dropped when the page goes away */
    onBack:function(fn){
      if(!SDK||!SDK.graniteEvent||!SDK.graniteEvent.addEventListener)return;
      try{var off=SDK.graniteEvent.addEventListener('backEvent',{onEvent:function(){try{fn();}catch(e){}},onError:function(){}});
        addEventListener('pagehide',function(){try{off&&off();}catch(e){}},{once:true});}catch(e){}
    },
    close:function(){
      try{if(SDK&&SDK.Screen&&SDK.Screen.close)return SDK.Screen.close();if(SDK&&SDK.closeView)return SDK.closeView();}catch(e){}
    },
    inviteOk:function(){return !!SDK&&idSet(CFG.inviteModuleId)&&sup(SDK.contactsViral);},
    /* Toss's share-reward sheet: onSent(data) for each friend it was sent to, onClose(data) at the end */
    invite:function(onSent,onClose){
      var off=null,closed=false;function close(d){if(closed)return;closed=true;try{off&&off();}catch(e){}onClose&&onClose(d||{});}
      try{off=SDK.contactsViral({options:{moduleId:CFG.inviteModuleId},
        onEvent:function(e){if(!e)return;if(e.type==='sendViral')onSent&&onSent(e.data||{});else if(e.type==='close')close(e.data);},
        onError:function(err){close({error:String(err)});}});}catch(e){close({error:String(e)});}
    },
    /* one score per mini-app on Toss's leaderboard: the server's checked total */
    leaderboard:function(total){
      try{var G=SDK&&SDK.Game;if(G&&G.setLeaderboardScore)return Promise.resolve(G.setLeaderboardScore({score:String(total)})).catch(function(){return null;});}catch(e){}
      return Promise.resolve(null);
    }
  };

  /* ---- server client ---- */
  var SK='jb-net-v1',QK='jb-net-q1',WEEK=7*86400000;
  var S=rd(SK,null)||{};var Q=rd(QK,[]);if(!Array.isArray(Q))Q=[];
  var on=!!CFG.apiBase,sessP=null,last={},failN=0,nextTry=0,noHash=false;
  function call(path,opt){
    opt=opt||{};var h={'content-type':'application/json'};if(opt.auth!==false&&S.token)h.authorization='Bearer '+S.token;
    var ctl=typeof AbortController!=='undefined'?new AbortController():null,tm=setTimeout(function(){ctl&&ctl.abort();},opt.timeout||8000);
    return fetch(CFG.apiBase+path,{method:opt.method||'GET',headers:h,body:opt.body!=null?JSON.stringify(opt.body):undefined,signal:ctl?ctl.signal:undefined})
      .then(function(r){clearTimeout(tm);return r.text().then(function(t){var j=null;try{j=t?JSON.parse(t):null;}catch(e){}return {ok:r.ok,code:r.status,j:j||{}};});},
            function(e){clearTimeout(tm);return {ok:false,code:0,j:{error:'network',detail:String(e&&e.message||e).slice(0,120)}};});
  }
  function session(force){
    if(!on)return Promise.resolve(false);
    if(!force&&S.token&&S.exp>Date.now())return Promise.resolve(true);
    if(sessP)return sessP;
    // after a failure wait 10 s, then 20, 40 ... up to 5 min; after 5 failures stop trying until the next launch
    if(noHash||failN>=5||Date.now()<nextTry)return Promise.resolve(false);
    sessP=Toss.userKey().then(function(hash){
      if(!hash){noHash=true;last.auth='no_hash';return false;}
      return call('/v1/session',{method:'POST',auth:false,body:{hash:hash,appVersion:CFG.appVersion,os:os}}).then(function(r){
        if(!r.ok||!r.j.token){last.auth=r.j.error||('http_'+r.code);failN++;nextTry=Date.now()+Math.min(300000,10000*Math.pow(2,failN-1));return false;}
        failN=0;nextTry=0;
        S={token:r.j.token,exp:Date.now()+23*3600000,nick:r.j.nick,listed:!!r.j.listed,dailyKey:r.j.dailyKey,genVersion:r.j.genVersion};wr(SK,S);last.auth='ok';
        flushQ();return true;
      });
    }).then(function(v){sessP=null;return v;},function(){sessP=null;return false;});
    return sessP;
  }
  // an authorised call that logs in again once if the token was refused
  function authed(path,opt){
    return session().then(function(ok){
      if(!ok)return {ok:false,code:0,j:{error:last.auth||'no_session'}};
      return call(path,opt).then(function(r){
        if(r.code!==401)return r;
        S.token=null;wr(SK,S);return session(true).then(function(ok2){return ok2?call(path,opt):r;});
      });
    });
  }
  function stageKey(stageNo,ymd){return stageNo>0?'s'+stageNo:'d'+ymd;}
  function startRun(key,mh,gv){
    if(!on)return Promise.resolve(null);
    return authed('/v1/runs',{method:'POST',body:{stage:key,mapHash:mh,genVersion:gv,appVersion:CFG.appVersion}})
      .then(function(r){last.start=r.ok?'ok':(r.j.error||'http_'+r.code);if(!r.ok&&r.j.detail)last.detail=r.j.detail;return r.ok&&r.j.runId?{runId:r.j.runId,key:key}:null;});
  }
  function keep(item){Q.push(item);if(Q.length>50)Q=Q.slice(-50);wr(QK,Q);}
  // sends a result; when the network is down it waits in the queue and goes later (the server takes results up to 7 days old)
  function finish(run,body){
    if(!on||!run)return Promise.resolve(null);
    var item={runId:run.runId,key:run.key,body:body,at:Date.now()};
    return authed('/v1/runs/'+run.runId+'/finish',{method:'POST',body:body,timeout:10000}).then(function(r){
      if(r.code===0||r.code===429||r.code>=500){keep(item);last.finish='queued';return null;}
      last.finish=r.ok?(r.j.status||'ok')+(r.j.reason?':'+r.j.reason:''):(r.j.error||'http_'+r.code);
      // a result the server refuses outright (bad time, unknown run) is shown as not counted
      return r.ok?r.j:{status:'rejected',reason:r.j.error||'http_'+r.code};
    });
  }
  var flushing=false;
  function flushQ(){
    if(!on||flushing||!Q.length)return;flushing=true;
    var now=Date.now();Q=Q.filter(function(x){return now-x.at<WEEK;});wr(QK,Q);
    var i=0;(function nx(){
      if(i>=Q.length){flushing=false;return;}
      var it=Q[i];
      authed('/v1/runs/'+it.runId+'/finish',{method:'POST',body:it.body,timeout:10000}).then(function(r){
        if(r.code===0||r.code===429||r.code>=500){i++;return nx();}
        Q.splice(i,1);wr(QK,Q);nx();
      });
    })();
  }
  /* today's progress board: furthest stage each player cleared today (Korea date) */
  function dailyProgress(n){
    if(!on)return Promise.resolve(null);
    return authed('/v1/daily-progress?top='+(n||10),{}).then(function(r){return r.ok?r.j:null;});
  }
  function board(key){
    if(!on)return Promise.resolve(null);
    return authed('/v1/boards/'+key+'?top=3&around=2',{}).then(function(r){return r.ok?r.j:null;});
  }
  /* sends logged events in pieces the server takes (200 events, under 64KB); true only when all went */
  function sendEvents(batch){
    if(!on)return Promise.resolve(false);
    var parts=[],cur=[],size=0;
    batch.forEach(function(e){var n=JSON.stringify(e).length+1;if(cur.length>=200||size+n>60000){parts.push(cur);cur=[];size=0;}cur.push(e);size+=n;});
    if(cur.length)parts.push(cur);
    var i=0;
    return (function nx(){
      if(i>=parts.length)return Promise.resolve(true);
      return authed('/v1/events',{method:'POST',body:{events:parts[i],appVersion:CFG.appVersion,os:os}}).then(function(r){
        // a batch the server refuses as malformed won't get better by resending, so it counts as handled
        if(r.ok||(r.code>=400&&r.code<500&&r.code!==401&&r.code!==429)){i++;return nx();}
        return false;
      });
    })();
  }
  if(on){
    if(window.TTLog)TTLog.setSender(sendEvents);
    addEventListener('online',function(){flushQ();window.TTLog&&TTLog.flush();});
    setTimeout(function(){session();},0);
  }
  if(Toss.real)setTimeout(Toss.loadAd,0);
  return {cfg:CFG,on:on,Toss:Toss,session:session,startRun:startRun,finish:finish,board:board,dailyProgress:dailyProgress,stageKey:stageKey,flushQ:flushQ,
    sendEvents:sendEvents,state:function(){return {on:on,nick:S.nick||null,listed:!!S.listed,queued:Q.length,last:last,real:Toss.real,failN:failN,noHash:noHash};}};
})();
