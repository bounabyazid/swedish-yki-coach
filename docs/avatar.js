/* Sofia's voice classroom. TalkingHead and HeadAudio are pinned open-source
 * modules; see README.md for licenses, model provenance and limitations. */
'use strict';
const SofiaVoice=(()=>{
  const TH='https://cdn.jsdelivr.net/gh/met4citizen/TalkingHead@7dfb8c08d76ade04d399c9f93347d606cfa426f1/modules/talkinghead.mjs';
  const HA='https://cdn.jsdelivr.net/gh/met4citizen/HeadAudio@fda35c9b21197001787ddebdc877e0cd05ffc52e/';
  const MODEL='https://raw.githubusercontent.com/met4citizen/TalkingHead/7dfb8c08d76ade04d399c9f93347d606cfa426f1/avatars/mpfb.glb';
  let head=null, headAudio=null, ctx=null, loading=false, loaded=false, audioSource=null, cancelPlayback=null, speechId=0;
  let session=false, sessionId=0, sessionMode='conversation', rec=null, retryTimer=null, emptyTurns=0, stage='Ready', caption='', mouthFrame=0;
  let speechActive=false, currentEngine='idle', portraitOnly=false, automaticAttempted=false;
  let browserVoiceWorker=null, browserVoiceReady=false, preparingVoice=false;
  let lastClip=null, directUrl=null, directAudio=null, audioDetail='';
  function reportAudio(message){
    audioDetail=message;
    for(const id of ['audioDiagnostics','listeningAudioStatus']){
      const node=el(id);if(node)node.textContent=id==='listeningAudioStatus'?stage+(message?' · '+message:''):message;
    }
  }
  function rememberClip(buffer,text,rate){
    // Retain a copy: decodeAudioData consumes its ArrayBuffer.
    lastClip={buffer:buffer.slice(0),text,rate};
    const b=el('replayDirect');if(b)b.disabled=false;
  }
  function clearDirect(){
    if(directAudio){directAudio.pause();directAudio.removeAttribute('src');directAudio.load();directAudio.hidden=true}
    if(directUrl){URL.revokeObjectURL(directUrl);directUrl=null}
  }
  function directPlayback(clip,id){
    if(id!==speechId||!clip)return Promise.resolve(false);
    const player=el('directAudio');if(!player||typeof player.play!=='function')return Promise.resolve(false);
    clearDirect();
    directAudio=player;
    directUrl=URL.createObjectURL(new Blob([clip.buffer],{type:'audio/wav'}));
    player.src=directUrl;player.hidden=false;player.muted=false;player.volume=1;player.playbackRate=clip.rate;const details=player.closest?.('details');if(details)details.open=true;
    return new Promise(resolve=>{
      let done=false;
      const finish=(ok,message)=>{
        if(done)return;done=true;
        player.onplaying=player.onended=player.onerror=player.onpause=null;
        if(id===speechId){
          cancelPlayback=null;preparingVoice=false;currentEngine='idle';resetMouth();speaking(false);
          setStage(ok?'Ready':'Direct audio paused or unavailable');if(message)reportAudio(message);
        }
        resolve(ok);
      };
      cancelPlayback=()=>{finish(false);player.pause();clearDirect()};
      player.onplaying=()=>{if(id!==speechId)return;currentEngine='html';speaking(true);face('happy');setStage('Sofia is speaking',clip.text);reportAudio('Standard audio player is playing · check speaker volume and output device.');resetMouth();nativeMouth(clip.text,clip.rate)};
      player.onended=()=>finish(true,'Standard audio playback finished.');
      player.onerror=()=>finish(false,'The standard player could not decode or play this audio.');
      player.onpause=()=>{if(!player.ended)finish(false,'Standard audio paused. Use Replay direct audio to restart.')};
      setStage('Starting standard audio player',clip.text);
      player.play().catch(e=>{finish(false,'Playback was blocked. Press Play in the audio player or Replay direct audio.');console.warn('Direct audio:',e)});
    });
  }
  async function playWav(buffer,text,id,rate=1){
    if(id!==speechId)return false;
    rememberClip(buffer,text,rate);
    if(el('audioOutput')?.value==='direct')return await directPlayback(lastClip,id);
    try{return await wavPlayback(buffer,text,id,rate)}
    catch(e){
      if(id!==speechId)return false;
      console.warn('Web Audio playback failed:',e);
      if(cancelPlayback){const cancel=cancelPlayback;cancelPlayback=null;cancel()}
      try{audioSource?.stop()}catch(_){}audioSource=null;
      reportAudio('Web Audio failed; trying the standard audio player.');
      return await directPlayback(lastClip,id);
    }
  }
  function deviceSwedishVoice(){try{const list=window.speechSynthesis?.getVoices()||[];return list.find(v=>v.lang.toLowerCase()==='sv-fi')||list.find(v=>/^sv(?:-|_)/i.test(v.lang)||v.lang.toLowerCase()==='sv')}catch(e){return null}}
  const el=id=>document.getElementById(id);
  const supported=()=>!!(window.SpeechRecognition||window.webkitSpeechRecognition);
  const audioContext=()=>{if(!ctx){const A=window.AudioContext||window.webkitAudioContext;if(!A)throw Error('Web Audio is unavailable');ctx=new A()}return ctx};
  function unlockAudio(){try{audioContext().resume().catch(()=>{})}catch(e){}}
  function update(){
    const b=el('avatarEnable'); if(b){b.disabled=loading;b.textContent=loading?'Loading 3D…':loaded?(portraitOnly?'Show 3D teacher':'Show portrait'):'Enable 3D teacher'}
    const status=el('avatarStatus');if(status)status.textContent=stage;
    const c=el('voiceCaption');if(c)c.textContent=typeof task!=='undefined'&&task?.sid==='listening'&&caption===task.q?.text?'':caption;
    const listenStatus=el('listeningAudioStatus');if(listenStatus)listenStatus.textContent=stage+(audioDetail?' · '+audioDetail:'');
    for(const id of ['voiceSessionStart','voiceMockStart']){const s=el(id);if(s)s.disabled=session||aiBusy||!aiConnected||!supported()}
    const stop=el('voiceSessionStop');if(stop)stop.disabled=!session;
    const label=el('voiceSessionState');if(label)label.textContent=session?stage:'Ready for a voice conversation';
    const engine=el('voiceEngine');if(engine)engine.textContent=aiHealth?.voice_ready?'Local Piper Swedish voice · audio-driven lip-sync':deviceSwedishVoice()?'Device Swedish voice · automatic neural fallback available':browserVoiceReady?'Browser Swedish neural voice · audio-driven lip-sync':'Browser Swedish neural voice · first use downloads about 100 MB; no Windows voice required.';
    const view=el('aiForm');if(view)for(const control of view.querySelectorAll('button,textarea'))control.disabled=session||aiBusy||(!aiConnected&&control.type==='submit');
    for(const selector of ['#aiConnectBtn','#aiProvider','#aiBrowserModel','#aiReset','#aiLevel','#aiSkill','[data-ai-mode]','[data-ai-quick]']){
      document.querySelectorAll(selector).forEach(control=>{control.disabled=session||aiBusy||(control.id==='aiConnectBtn'&&aiConnected&&typeof aiProvider!=='undefined'&&aiProvider!=='ollama')||(control.hasAttribute('data-ai-quick')&&!aiConnected)})
    }
  }
  function setStage(value,text){stage=value;if(text!==undefined)caption=text;update()}
  function speaking(on){speechActive=on;if(on)preparingVoice=false;el('speakingIndicator')?.classList.toggle('active',on);el('avatarStage')?.classList.toggle('talking',on)}
  function face(mood){if(!loaded)return;try{head.setMood(mood);head.lookAtCamera(850);if(mood==='happy')head.speakWithHands()}catch(e){console.debug('Avatar reaction:',e.message)}}
  function fixed(key,value){if(loaded&&head.mtAvatar?.[key])head.setFixedValue(key,value,55)}
  const visemeKeys=['viseme_aa','viseme_E','viseme_I','viseme_O','viseme_U','viseme_PP','viseme_SS','viseme_TH','viseme_DD','viseme_FF','viseme_kk','viseme_nn','viseme_RR','viseme_CH','viseme_sil'];
  function resetMouth(){cancelAnimationFrame(mouthFrame);mouthFrame=0;for(const k of ['jawOpen','mouthFunnel','mouthPucker',...visemeKeys])fixed(k,null);if(headAudio){headAudio.visemeActive=-1;headAudio.visemeAlphas?.fill(0)}if(head)for(const k of visemeKeys){if(head.mtAvatar?.[k])Object.assign(head.mtAvatar[k],{newvalue:0,needsUpdate:true})}}
  // Browser speech provides boundary events on some voices, but no PCM stream.
  // This fallback approximates Swedish mouth shapes from local text and timing.
  function nativeMouth(text,rate){
    let t0=performance.now(),index=0,active='';
    const sync=(i)=>{if(Number.isFinite(i)){index=Math.max(0,i);t0=performance.now()}};
    const tick=now=>{
      if(!speechActive)return;
      const i=Math.min(text.length-1,index+Math.floor((now-t0)/(95/rate)));
      const c=(text[i]||' ').toLowerCase();
      const shape=/[bmp]/.test(c)?'PP':/[fv]/.test(c)?'FF':/[oåö]/.test(c)?'O':/[uy]/.test(c)?'U':/[i]/.test(c)?'I':/[eä]/.test(c)?'E':/[a]/.test(c)?'aa':/[dt]/.test(c)?'DD':/[sz]/.test(c)?'SS':/[kg]/.test(c)?'kk':/[n]/.test(c)?'nn':/[rl]/.test(c)?'RR':'sil';
      if(loaded&&shape!==active){if(active)fixed('viseme_'+active,0);active=shape;fixed('viseme_'+shape,shape==='sil'?0:.55)}
      mouthFrame=requestAnimationFrame(tick);
    };
    mouthFrame=requestAnimationFrame(tick);return sync;
  }
  async function enable(interactive=true){
    if(loading)return false;
    if(loaded){if(interactive){portraitOnly=!portraitOnly;el('avatarStage').classList.toggle('avatar-ready',!portraitOnly);el('avatarCanvas').hidden=portraitOnly;update()}return true}
    loading=true;if(!speechActive&&!session&&!preparingVoice)setStage('Loading 3D avatar · about 35 MB');
    let candidate=null;
    try{
      const container=el('avatarCanvas');container.hidden=false;
      // Do not wait on AudioContext.resume() during automatic loading; browsers
      // unlock audio only following a real user gesture.
      const audio=audioContext();if(interactive)audio.resume().catch(()=>{});
      const {TalkingHead}=await import(TH);
      candidate=new TalkingHead(container,{audioCtx:audio,cameraView:'upper',cameraRotateEnable:true,cameraZoomEnable:true,modelPixelRatio:Math.min(devicePixelRatio,1.5),modelFPS:30,avatarMood:'happy',avatarIdleEyeContact:.65,avatarSpeakingEyeContact:.85,lipsyncModules:[],lightAmbientIntensity:2,lightDirectIntensity:18});
      await candidate.showAvatar({url:MODEL,body:'F',avatarMood:'happy'}, e=>{if(e.total&&!session&&!speechActive&&!preparingVoice)setStage('Loading 3D avatar · '+Math.round(e.loaded/e.total*100)+'%')});
      head=candidate;loaded=true;portraitOnly=false;el('avatarStage').classList.add('avatar-ready');if(!session&&!speechActive&&!preparingVoice)setStage('3D teacher ready');
      try{
        const {HeadAudio}=await import(HA+'modules/headaudio.mjs');
        await audio.audioWorklet.addModule(HA+'modules/headworklet.mjs');
        const node=new HeadAudio(audio,{visemeMinMs:85,parameterData:{silMode:0,vadGateActiveDb:-45,vadGateInactiveDb:-55}});
        await node.loadModel(HA+'dist/model-en-mixed.bin');
        node.onvalue=(key,value)=>{if(currentEngine==='wav'&&head.mtAvatar?.[key])Object.assign(head.mtAvatar[key],{newvalue:value,needsUpdate:true})};
        node.onstarted=()=>{if(currentEngine==='wav'){head.lookAtCamera(500);head.speakWithHands()}};
        head.opt.update=node.update.bind(node);headAudio=node;
        if(!session&&!speechActive&&!preparingVoice)setStage('3D ready · audio lip-sync available');
      }catch(e){console.warn('Viseme model unavailable',e);if(!session&&!speechActive&&!preparingVoice)setStage('3D ready · approximate lip-sync')}
      return true;
    }catch(e){console.warn('3D avatar unavailable',e);if(candidate)try{candidate.stopSpeaking();candidate.stop()}catch(_){};el('avatarCanvas').replaceChildren();el('avatarCanvas').hidden=true;if(!session&&!speechActive&&!preparingVoice)setStage('3D unavailable · portrait mode');if(interactive)showToast('3D could not load. Check WebGL and Internet access, then try again.');return false}
    finally{loading=false;update()}
  }
  function cancelSpeech(){speechId++;preparingVoice=false;if(cancelPlayback){let f=cancelPlayback;cancelPlayback=null;f()}try{window.speechSynthesis?.cancel()}catch(e){}try{audioSource?.stop()}catch(e){}audioSource=null;currentEngine='idle';resetMouth();speaking(false);if(directAudio&&!directAudio.paused)directAudio.pause()}
  async function wavPlayback(buffer,text,id,rate=1){
    const audio=audioContext();await Promise.race([audio.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Audio playback was blocked')),2500))]);if(id!==speechId)return false;
    const decoded=await audio.decodeAudioData(buffer);if(id!==speechId)return false;
    if(decoded.numberOfChannels&&typeof decoded.getChannelData==='function'){
      let peak=0;for(let i=0;i<decoded.numberOfChannels;i++){const samples=decoded.getChannelData(i);for(let j=0;j<samples.length;j++)peak=Math.max(peak,Math.abs(samples[j]));}
      if(!Number.isFinite(peak)||peak<0.0001){reportAudio('Warning: decoded WAV contains no measurable speech signal.');throw Error('Generated WAV contains no measurable speech signal')}
      reportAudio('Audio decoded: '+decoded.duration.toFixed(1)+' s · signal peak '+Math.round(peak*100)+'% · Web Audio '+audio.state+'.');
    }
    return new Promise(resolve=>{
      const src=audio.createBufferSource(), gain=audio.createGain();src.buffer=decoded;src.playbackRate.value=rate;src.connect(gain);audioSource=src;currentEngine='wav';
      let analyser=null,delay=null,frame=0,done=false,tail=null;
      if(headAudio&&loaded){
        // Keep a direct audible route independent of the viseme worklet.
        delay=audio.createDelay(.3);delay.delayTime.value=.08;gain.connect(delay);delay.connect(audio.destination);
        try{gain.connect(headAudio)}catch(e){console.warn('Lip-sync input unavailable:',e);nativeMouth(text,rate)}
      }
      else{gain.connect(audio.destination);analyser=audio.createAnalyser();gain.connect(analyser);let a=new Float32Array(analyser.fftSize);const tick=()=>{analyser.getFloatTimeDomainData(a);let rms=Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);fixed('jawOpen',Math.min(.75,rms*5));frame=requestAnimationFrame(tick)};tick()}
      const finish=ok=>{if(done)return;done=true;clearTimeout(tail);cancelAnimationFrame(frame);for(const n of [src,gain,delay,analyser])try{n?.disconnect()}catch(e){};currentEngine='idle';resetMouth();speaking(false);if(id===speechId){cancelPlayback=null;audioSource=null;setStage('Ready')};resolve(ok)};
      cancelPlayback=()=>{try{src.stop()}catch(e){}finish(false)};
      src.onended=()=>{tail=setTimeout(()=>finish(true),delay?120:0)};speaking(true);face('happy');setStage('Sofia is speaking',text);src.start();
    });
  }
  function nativePlayback(text,rate,id,voice){return new Promise(resolve=>{
    if(!voice||!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance){resolve(false);return}
    const u=new SpeechSynthesisUtterance(text);u.lang=voice.lang;u.voice=voice;u.rate=rate;let done=false,timeout,sync=null;
    const finish=ok=>{if(done)return;done=true;clearTimeout(timeout);currentEngine='idle';resetMouth();speaking(false);if(id===speechId){cancelPlayback=null;setStage('Ready')};resolve(ok)};
    cancelPlayback=()=>finish(false);u.onstart=()=>{if(id!==speechId)return;currentEngine='native';speaking(true);face('happy');setStage('Sofia is speaking',text);sync=nativeMouth(text,rate)};
    u.onboundary=e=>{if(sync&&e.name!=='sentence')sync(e.charIndex)};
    u.onend=()=>finish(true);u.onerror=()=>finish(false);
    timeout=setTimeout(()=>{if(!done){speechSynthesis.cancel();finish(false)}},Math.max(12000,text.length*180));
    speechSynthesis.speak(u);
  })}
  function browserWav(text,id){
    return new Promise((resolve,reject)=>{
      if(!window.Worker){reject(Error('Web Workers unavailable'));return}
      if(!browserVoiceWorker)browserVoiceWorker=new Worker(new URL('browser-voice-worker.js?v=voice-repair-2',location.href),{type:'module'});
      const worker=browserVoiceWorker;let done=false,timer;
      const finish=(value,error,restart=false)=>{
        if(done)return;done=true;clearTimeout(timer);worker.removeEventListener('message',onMessage);worker.removeEventListener('error',onError);
        if(restart){worker.terminate();if(browserVoiceWorker===worker)browserVoiceWorker=null;browserVoiceReady=false}
        if(id===speechId)cancelPlayback=null;
        if(error)reject(error);else resolve(value);
      };
      const onMessage=({data})=>{
        if(data?.id!==id||id!==speechId)return;
        if(data.type==='progress'){const mb=Math.round(data.loaded/1048576);const progress=data.total>0?Math.min(100,Math.round(data.loaded/data.total*100))+'%':mb+' MB';setStage('Downloading Swedish voice · '+progress,text)}
        else if(data.type==='status')setStage(data.message,text);
        else if(data.type==='audio'){browserVoiceReady=true;update();finish(data.buffer,null)}
        else if(data.type==='error')finish(null,Error(data.message+(data.detail?' '+data.detail:'')),true);
      };
      const onError=()=>finish(null,Error('Browser voice worker failed'),true);
      worker.addEventListener('message',onMessage);worker.addEventListener('error',onError);
      cancelPlayback=()=>finish(null,null,true);
      timer=setTimeout(()=>finish(null,Error('Browser voice download or generation timed out'),true),240000);
      setStage(browserVoiceReady?'Generating Swedish neural speech…':'Preparing browser Swedish voice · first use may take a few minutes',text);
      worker.postMessage({id,text});
    });
  }
  async function speak(text,rate=1,force=false){
    if(!text||(!state.voice&&!force))return false;
    // Repeated clicks used to terminate the worker and restart its first download.
    if(preparingVoice&&caption===text){reportAudio('Voice is already loading. Please wait or press Stop to cancel.');return false}
    cancelSpeech();clearDirect();lastClip=null;const replay=el('replayDirect');if(replay)replay.disabled=true;audioDetail='';reportAudio('');const id=speechId;preparingVoice=true;setStage('Preparing speech',text);
    // Unlock Web Audio only when this call occurs within an explicit user gesture.
    if(navigator.userActivation?.isActive){try{audioContext().resume().catch(()=>{})}catch(e){}}
    if(aiHealth?.voice_ready){try{
      const r=await fetch(aiEndpoint+'/api/speech',{method:'POST',headers:aiHeaders(),body:JSON.stringify({text,rate}),signal:AbortSignal.timeout(60000)});
      if(!r.ok)throw Error('Local voice did not respond');const j=await r.json();if(id!==speechId)return false;
      const raw=Uint8Array.from(atob(j.audio),c=>c.charCodeAt(0));return await playWav(raw.buffer,text,id);
    }catch(e){if(id!==speechId)return false;showToast('Local voice unavailable; trying browser speech.')}}
    if(id!==speechId)return false;
    if(text==='Hej! Jag heter Sofia. Välkommen! Vi ska lära oss svenska tillsammans. Vi börjar med grunderna.'&&rate===1){try{let r=await fetch('sofia-hello.wav');if(!r.ok)throw Error('Sample unavailable');return await playWav(await r.arrayBuffer(),text,id)}catch(e){if(id!==speechId)return false}}
    // If there is no Swedish system voice, never rely on a mismatched language.
    // Use the locally running Piper browser model instead (no learner text to a TTS API).
    const voice=deviceSwedishVoice();
    if(voice&&el('audioOutput')?.value!=='direct'){const ok=await nativePlayback(text,rate,id,voice);if(ok||id!==speechId)return ok;}
    try{
      const buffer=await browserWav(text,id);if(!buffer||id!==speechId)return false;
      return await playWav(buffer,text,id,rate);
    }catch(e){if(id!==speechId)return false;console.warn('Browser Swedish speech:',e);preparingVoice=false;setStage('Swedish voice unavailable · see voice setup',text);reportAudio('Neural voice error: '+(e?.message||'unknown error')+'. Try again or test the bundled greeting.');showToast('Browser voice could not load. Check the audio status for details.');return false}

  }
  function stopSession(){session=false;sessionId++;clearTimeout(retryTimer);try{rec?.abort()}catch(e){}rec=null;cancelSpeech();setStage('Ready','');}
  function listen(id){
    if(!session||id!==sessionId||location.hash!=='#ai')return;
    const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){stopSession();showToast('This browser does not support Swedish dictation. Use Chrome or Edge, or type your answer.');return}
    const recognition=new R();rec=recognition;recognition.lang='sv-SE';recognition.continuous=false;recognition.interimResults=true;let final='',failure='';
    recognition.onstart=()=>{if(id!==sessionId)return;setStage('Listening to you','Säg något på svenska…');face('neutral')};
    recognition.onresult=e=>{if(id!==sessionId)return;let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)final+=' '+t;else interim+=' '+t}setStage('Listening to you',(final+interim).trim())};
    recognition.onerror=e=>{failure=e.error};
    recognition.onend=async()=>{if(rec===recognition)rec=null;if(!session||id!==sessionId)return;
      if(!final.trim()){
        if((!failure||failure==='no-speech')&&emptyTurns++<2){setStage('Waiting for your answer','Speak when you are ready…');retryTimer=setTimeout(()=>listen(id),450);return}
        stopSession();showToast(failure==='not-allowed'||failure==='service-not-allowed'?'Microphone permission denied.':'No speech recognised. Start the session again or type your answer.');return
      }
      if(failure&&failure!=='no-speech'){stopSession();showToast('Microphone recognition was interrupted.');return}
      emptyTurns=0;setStage('Sofia is thinking',final.trim());face('neutral');const result=await aiSend(final.trim(),sessionMode,true);
      if(!session||id!==sessionId)return;
      if(result?.spoken)listen(id);else{stopSession();showToast('Voice conversation paused. Check the AI connection and Swedish speech playback.')}
    };
    try{recognition.start()}catch(e){stopSession();showToast('Could not start microphone. Try again.')}
  }
  async function startSession(mode){
    if(session||!aiConnected||aiBusy)return;
    if(!supported()){showToast('Use a browser supporting Swedish dictation, such as Chrome or Edge.');return}
    cancelSpeech();state.voice=true;save();nav();session=true;sessionMode=mode;const id=++sessionId;emptyTurns=0;
    try{audioContext().resume().catch(()=>{})}catch(e){}
    openCoach();
    setStage('Requesting microphone permission');
    if(navigator.mediaDevices?.getUserMedia){try{const media=await navigator.mediaDevices.getUserMedia({audio:true});media.getTracks().forEach(track=>track.stop())}catch(e){if(id===sessionId){stopSession();showToast('Microphone access was not granted. Please allow it or type your answer.')}return}}
    if(!session||id!==sessionId)return;
    setStage(mode==='mock'?'Starting YKI speaking rehearsal':'Starting Swedish conversation');
    const first=mode==='mock'?'Begin an original YKI-style speaking rehearsal at my selected level. Act as the examiner and give me one speaking prompt in Swedish.':'Begin our Swedish voice conversation at my selected level. Ask me one question in Swedish.';
    const result=await aiSend(first,mode,true);
    if(!session||id!==sessionId)return;
    if(result?.spoken)listen(id);else{stopSession();showToast('Could not start the spoken session. Check your selected coaching engine and Swedish voice settings.')}
  }
  function renderPanel(){
    const anchor=el('aiForm');if(!anchor||el('voiceSessionPanel'))return;
    const p=document.createElement('section');p.id='voiceSessionPanel';p.className='voice-session-panel';
    p.innerHTML='<div class="row spread"><div><h3>Voice classroom</h3><span class="caption">Sofia speaks first. After each answer the microphone reopens.</span></div><span class="pill" id="voiceSessionState" role="status">Ready</span></div><div class="row"><button type="button" class="primary" id="voiceSessionStart">🎙 Start conversation</button><button type="button" class="outline" id="voiceMockStart">Start YKI speaking rehearsal</button><button type="button" class="outline" id="voiceSessionStop">■ Stop</button></div><p id="voiceEngine" class="caption"></p><p class="caption">'+(supported()?'Microphone starts only after you choose a session; browser dictation may use its provider’s service.':'Speech recognition is unsupported here. Try Chrome or Edge or type an answer.')+' YKI practice is original and not officially scored.</p>';
    anchor.before(p);el('voiceSessionStart').onclick=()=>startSession('conversation');el('voiceMockStart').onclick=()=>startSession('mock');el('voiceSessionStop').onclick=stopSession;update();
  }
  function init(){
    el('avatarEnable').onclick=()=>enable(true);
    const replay=el('replayDirect');if(replay)replay.onclick=()=>{
      if(!lastClip)return;
      if(session)stopSession();else cancelSpeech();
      directPlayback(lastClip,speechId);
    };
    const output=el('audioOutput');if(output)output.onchange=()=>{
      reportAudio(output.value==='direct'?'Standard audio selected. Generated speech plays in the browser media player.':'Automatic audio selected. 3D lip-sync uses Web Audio.');
    };
    el('avatarWave').onclick=()=>{if(!loaded||portraitOnly){showToast('Show the 3D teacher first.');return}face('happy');try{head.playGesture('handup',2,true);setStage('Hej!')}catch(e){}};
    el('avatarStop').onclick=()=>{if(session)stopSession();else{cancelSpeech();setStage('Ready','')}};
    update();
    // 3D is the default experience. No microphone or voice autoplay.
    if(!navigator.connection?.saveData){
      const attempt=()=>{if(!automaticAttempted&&el('avatarStage').getBoundingClientRect().width>0){automaticAttempted=true;setTimeout(()=>{if(!loaded&&!loading)enable(false)},450)}};
      if(window.ResizeObserver){const watcher=new ResizeObserver(attempt);watcher.observe(el('avatarStage'))}else attempt();
    }
  }
  return {init,enable,speak,cancelSpeech,stopSession,renderPanel,update,face,unlockAudio,get active(){return session},get ready(){return loaded}};
})();
