/* Sofia virtual voice tutor. Original integration of TalkingHead and HeadAudio (MIT).
 * Upstream attribution and dependency URLs: README.md. No paid API keys. */
'use strict';
const SofiaVoice=(()=>{
  const TH='https://cdn.jsdelivr.net/gh/met4citizen/TalkingHead@7dfb8c08d76ade04d399c9f93347d606cfa426f1/modules/talkinghead.mjs';
  const HA='https://cdn.jsdelivr.net/gh/met4citizen/HeadAudio@fda35c9b21197001787ddebdc877e0cd05ffc52e/';
  const MODEL='https://raw.githubusercontent.com/met4citizen/TalkingHead/7dfb8c08d76ade04d399c9f93347d606cfa426f1/avatars/mpfb.glb';
  let head=null, headAudio=null, ctx=null, loading=false, loaded=false, audioSource=null, cancelPlayback=null, speechId=0;
  let session=false, sessionId=0, rec=null, stage='Ready', caption='', mouthFrame=0;
  const el=id=>document.getElementById(id);
  function update(){
    const b=el('avatarEnable'); if(b){b.disabled=loading;b.textContent=loading?'Loading 3D teacher…':loaded?'3D teacher active':'Enable 3D teacher'}
    const status=el('avatarStatus');if(status)status.textContent=stage;
    const c=el('voiceCaption');if(c)c.textContent=caption;
    const s=el('voiceSessionStart');if(s){s.disabled=session||aiBusy||!aiConnected;s.textContent=session?'Voice session active':'🎙 Start voice conversation'}
    const stop=el('voiceSessionStop');if(stop)stop.disabled=!session;
    const label=el('voiceSessionState');if(label)label.textContent=session?stage:'Ready for a voice conversation';
  }
  function setStage(value, text){stage=value;if(text!==undefined)caption=text;update();}
  function speaking(on){el('speakingIndicator')?.classList.toggle('active',on);el('avatarStage')?.classList.toggle('talking',on);}
  function face(mood){if(!loaded)return;try{head.setMood(mood);head.lookAtCamera(650);if(mood==='happy')head.speakWithHands(0,0.9)}catch(e){console.debug('Avatar reaction:',e.message)}}
  function fixed(key,value){if(loaded&&head.mtAvatar?.[key])head.setFixedValue(key,value,35)}
  function resetMouth(){cancelAnimationFrame(mouthFrame);mouthFrame=0;for(const k of ['jawOpen','mouthFunnel','mouthPucker','mouthSmileLeft','mouthSmileRight'])fixed(k,null);}
  // Native voices do not expose PCM. Use word-boundary events and a bounded mouth cycle as an approximation.
  function nativeMouth(text){if(!loaded)return;let n=0,t0=performance.now();const tick=now=>{let i=Math.min(text.length-1,Math.floor((now-t0)/85));let v=text[i]?.toLowerCase()||'';let open=/[aåäeioöuy]/.test(v)?0.55:/[bmp]/.test(v)?0.03:0.22;fixed('jawOpen',open*(0.75+0.25*Math.sin(now/52)));fixed('mouthPucker',/[oöuyå]/.test(v)?0.35:0);n++;mouthFrame=requestAnimationFrame(tick)};mouthFrame=requestAnimationFrame(tick)}
  async function enable(){
    if(loading||loaded)return;loading=true;setStage('Loading 3D avatar · about 35 MB');
    let candidate=null;
    try{
      const container=el('avatarCanvas');container.hidden=false;
      // Create/resume audio on the explicit enable click; subsequent speech is turn-based.
      ctx=ctx||new AudioContext();await ctx.resume();
      const {TalkingHead}=await import(TH);
      candidate=new TalkingHead(container,{audioCtx:ctx,cameraView:'upper',cameraRotateEnable:true,cameraZoomEnable:true,modelPixelRatio:Math.min(devicePixelRatio,1.5),modelFPS:30,avatarMood:'happy',avatarIdleEyeContact:.6,avatarSpeakingEyeContact:.85,lipsyncModules:[],lightAmbientIntensity:2,lightDirectIntensity:18});
      await candidate.showAvatar({url:MODEL,body:'F',avatarMood:'happy'}, e=>{if(e.total)setStage('Loading 3D avatar · '+Math.round(e.loaded/e.total*100)+'%')});
      head=candidate;loaded=true;el('avatarStage').classList.add('avatar-ready');setStage('3D teacher ready');
      try{
        const {HeadAudio}=await import(HA+'modules/headaudio.mjs');
        await ctx.audioWorklet.addModule(HA+'modules/headworklet.mjs');
        const node=new HeadAudio(ctx,{visemeMinMs:85,parameterData:{silMode:0,vadGateActiveDb:-45,vadGateInactiveDb:-55}});
        await node.loadModel(HA+'dist/model-en-mixed.bin');
        node.onvalue=(key,value)=>{if(head.mtAvatar?.[key])Object.assign(head.mtAvatar[key],{newvalue:value,needsUpdate:true})};
        node.onstarted=()=>{head.lookAtCamera(500);head.speakWithHands(0,.8)};
        head.opt.update=node.update.bind(node);headAudio=node;
        setStage('3D teacher ready · audio lip-sync');
      }catch(e){console.warn('Viseme model unavailable',e);setStage('3D teacher ready · approximate lip-sync')}
    }catch(e){console.warn('3D avatar unavailable',e);if(candidate)try{candidate.stopSpeaking();candidate.stop()}catch(_){};el('avatarCanvas').hidden=true;setStage('3D unavailable · portrait mode');showToast('The 3D model could not load. Check WebGL and Internet access, then try again.')}
    finally{loading=false;update()}
  }
  function cancelSpeech(){speechId++;if(cancelPlayback){let f=cancelPlayback;cancelPlayback=null;f()}try{speechSynthesis.cancel()}catch(e){}try{audioSource?.stop()}catch(e){}audioSource=null;resetMouth();speaking(false)}
  async function wavPlayback(buffer,text,id){
    ctx=ctx||new AudioContext();await ctx.resume();if(id!==speechId)return false;
    const decoded=await ctx.decodeAudioData(buffer);if(id!==speechId)return false;
    return new Promise(resolve=>{
      const src=ctx.createBufferSource(), gain=ctx.createGain();src.buffer=decoded;src.connect(gain);audioSource=src;
      let analyser=null,frame=0,done=false;
      if(headAudio&&loaded){gain.connect(headAudio);const delay=ctx.createDelay(.3);delay.delayTime.value=.08;gain.connect(delay);delay.connect(ctx.destination)}
      else{gain.connect(ctx.destination);if(loaded){analyser=ctx.createAnalyser();gain.connect(analyser);let a=new Float32Array(analyser.fftSize);const tick=()=>{analyser.getFloatTimeDomainData(a);let rms=Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);fixed('jawOpen',Math.min(.75,rms*5));frame=requestAnimationFrame(tick)};tick()}}
      const finish=ok=>{if(done)return;done=true;cancelAnimationFrame(frame);try{src.disconnect();gain.disconnect()}catch(e){};resetMouth();speaking(false);if(id===speechId){cancelPlayback=null;audioSource=null;setStage('Ready')};resolve(ok)};
      cancelPlayback=()=>{try{src.stop()}catch(e){}finish(false)};
      src.onended=()=>finish(true);speaking(true);face('happy');setStage('Sofia is speaking',text);src.start();
    });
  }
  function nativePlayback(text,rate,id){return new Promise(resolve=>{
    if(!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance){showToast('Voice unavailable. Install a Swedish device voice or enable local Piper.');resolve(false);return}
    const available=speechSynthesis.getVoices();const voice=available.find(v=>v.lang.toLowerCase()==='sv-fi')||available.find(v=>v.lang.toLowerCase().startsWith('sv'));
    if(!voice&&available.length){showToast('No Swedish voice installed. Enable Swedish speech in your device settings, or install Piper.');resolve(false);return}
    const u=new SpeechSynthesisUtterance(text);u.lang=voice?.lang||'sv-SE';if(voice)u.voice=voice;u.rate=rate;let done=false,timeout;
    const finish=ok=>{if(done)return;done=true;clearTimeout(timeout);resetMouth();speaking(false);if(id===speechId){cancelPlayback=null;setStage('Ready')};resolve(ok)};
    cancelPlayback=()=>finish(false);u.onstart=()=>{if(id!==speechId)return;speaking(true);face('happy');setStage('Sofia is speaking',text);nativeMouth(text)};
    u.onend=()=>finish(true);u.onerror=e=>{if(id===speechId&&e.error!=='canceled'&&e.error!=='interrupted')showToast('Speech failed. Try a Swedish device voice or local Piper.');finish(false)};
    timeout=setTimeout(()=>{if(!done){speechSynthesis.cancel();showToast('Speech timed out. Check your Swedish voice settings.');finish(false)}},Math.max(10000,text.length*160));
    speechSynthesis.speak(u);
  })}
  async function speak(text,rate=1,force=false){
    if(!text||(!state.voice&&!force))return false;
    cancelSpeech();const id=speechId;setStage('Preparing speech',text);
    // Prefer local Piper WAV if the connected backend reports a loaded voice. No audio is sent to CDN dependencies.
    if(aiHealth?.voice_ready){try{
      const r=await fetch(aiEndpoint+'/api/speech',{method:'POST',headers:aiHeaders(),body:JSON.stringify({text,rate}),signal:AbortSignal.timeout(60000)});
      if(!r.ok)throw Error('Local voice did not respond');const j=await r.json();if(id!==speechId)return false;
      const raw=Uint8Array.from(atob(j.audio),c=>c.charCodeAt(0));return await wavPlayback(raw.buffer,text,id);
    }catch(e){if(id!==speechId)return false;showToast('Local voice unavailable; trying device speech.')}}
    if(id!==speechId)return false;
    if(text==='Hej! Jag heter Sofia. Välkommen! Vi ska lära oss svenska tillsammans. Vi börjar med grunderna.'&&rate===1){try{let r=await fetch('sofia-hello.wav');if(!r.ok)throw Error('Sample unavailable');return await wavPlayback(await r.arrayBuffer(),text,id)}catch(e){if(id!==speechId)return false}}
    return nativePlayback(text,rate,id);
  }
  function stopSession(){session=false;sessionId++;try{rec?.abort()}catch(e){}rec=null;cancelSpeech();setStage('Ready');}
  function listen(id){
    if(!session||id!==sessionId||location.hash!=='#ai')return;
    const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){stopSession();showToast('This browser does not support Swedish dictation. Use Chrome or Edge, or type your answer.');return}
    rec=new R();rec.lang='sv-SE';rec.continuous=false;rec.interimResults=true;let final='',failure='';
    rec.onstart=()=>{setStage('Listening to you','Säg något på svenska…');face('neutral')};
    rec.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)final+=' '+t;else interim+=' '+t}setStage('Listening to you',(final+interim).trim())};
    rec.onerror=e=>{failure=e.error};
    rec.onend=async()=>{rec=null;if(!session||id!==sessionId)return;if(failure||!final.trim()){stopSession();showToast(failure==='not-allowed'?'Microphone permission denied.':'No speech recognised. Start the session again or type your answer.');return}
      setStage('Sofia is thinking',final.trim());face('neutral');const result=await aiSend(final.trim(),'conversation',true);if(!session||id!==sessionId)return;
      if(result?.spoken)listen(id);else{stopSession();showToast('Voice session paused. Check the AI connection and Swedish speech playback.')}};
    try{rec.start()}catch(e){stopSession();showToast('Could not start microphone. Try again.')}
  }
  function startSession(){if(session||!aiConnected||aiBusy)return;cancelSpeech();state.voice=true;save();nav();session=true;sessionId++;setStage('Starting microphone');listen(sessionId)}
  function renderPanel(){const anchor=el('aiForm');if(!anchor||el('voiceSessionPanel'))return;const p=document.createElement('section');p.id='voiceSessionPanel';p.className='voice-session-panel';p.innerHTML='<div class="row spread"><div><h3>Voice classroom</h3><span class="caption">Speak in Swedish, hear Sofia answer, then the microphone reopens.</span></div><span class="pill" id="voiceSessionState" role="status">Ready</span></div><div class="row"><button type="button" class="primary" id="voiceSessionStart">🎙 Start voice conversation</button><button type="button" class="outline" id="voiceSessionStop">■ Stop conversation</button></div><p class="caption">Microphone opens only after you start a session. Browser dictation may use its provider’s speech service. Select Enable 3D teacher to animate Sofia.</p><p class="caption">Speech engine: '+(aiHealth?.voice_ready?'Local Piper Swedish neural voice':'Device Swedish voice (Piper optional)')+'</p>';anchor.before(p);el('voiceSessionStart').onclick=startSession;el('voiceSessionStop').onclick=stopSession;update()}
  function init(){el('avatarEnable').onclick=enable;el('avatarWave').onclick=()=>{if(!loaded){showToast('Enable the 3D teacher first.');return}face('happy');head.playGesture('handup',2,true);setStage('Hej!')};el('avatarStop').onclick=()=>{if(session)stopSession();else{cancelSpeech();setStage('Ready')}};update()}
  return {init,enable,speak,cancelSpeech,stopSession,renderPanel,update,face,get active(){return session},get ready(){return loaded}};
})();
