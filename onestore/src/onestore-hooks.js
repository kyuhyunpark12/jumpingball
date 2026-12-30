/* 점핑볼 ONE store hooks: what the ONE store app's pause, resume, exit and back key do in the game.
   Loaded after main.js, which hands its state over as window.JBGame. */
window.JBHooks=(function(){
  var G=function(){return window.JBGame||null;};
  function shown(id){var el=document.getElementById(id);return !!(el&&el.classList.contains('show'));}
  return {
    // app went to the background: stop input and sound, and put a running stage behind the pause menu
    pause:function(){try{var g=G();if(!g)return;g.releaseAll();if(g.scr==='game')g.menu();var ac=g.ac;if(ac&&ac.state==='running')ac.suspend();}catch(e){}},
    // back to the app: sound comes back; the stage stays paused until the player taps CONTINUE
    resume:function(){try{var g=G();if(!g)return;var ac=g.ac;if(ac&&ac.state==='suspended'&&g.save.sound)ac.resume();}catch(e){}},
    // the app is closing: save now (localStorage is synchronous)
    save:function(){try{var g=G();if(g)g.persist();}catch(e){}},
    // back key: close a popup, pause a stage, or leave the pause menu; on the home screen the app handles it (exit)
    back:function(){try{
      var g=G();if(!g)return false;
      if(shown('nolife')){var w=document.getElementById('nlWait');if(w)w.click();return true;}
      if(shown('setting')){g.closeAll();return true;}
      if(g.scr==='game'||g.scr==='clear'){g.menu();return true;}
      if(g.scr==='menu'&&g.paused()){g.resume();return true;}
      return false;
    }catch(e){return false;}}
  };
})();
