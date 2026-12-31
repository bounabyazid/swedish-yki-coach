// Fixture: standard media playback works independently of Web Audio and preserves slow rates.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const wav=fs.readFileSync(path.join(__dirname,'../docs/sofia-hello.wav'));
assert.equal(wav.toString('ascii',0,4),'RIFF');
assert.equal(wav.toString('ascii',8,12),'WAVE');
const buffers=[],stages=[],workers=[];
const node=()=>({classList:{toggle(){},add(){}},querySelectorAll:()=>[],set textContent(v){stages.push(v)}});
const audio={...node(),hidden:true,paused:true,ended:false,volume:0,muted:true,
  removeAttribute(){},load(){},closest:()=>({open:false}),
  play(){this.paused=false;this.ended=false;queueMicrotask(()=>this.onplaying?.());this.timer=setTimeout(()=>{this.ended=true;this.paused=true;this.onended?.()},20);return Promise.resolve()},
  pause(){clearTimeout(this.timer);this.paused=true;this.onpause?.()}};
const output={value:'direct'};
const elements=new Map([['directAudio',audio],['audioOutput',output],['replayDirect',node()],['avatarEnable',node()],['avatarWave',node()],['avatarStop',node()],['avatarStatus',node()],['speakingIndicator',node()],['avatarStage',node()],['listeningAudioStatus',node()]]);
class WorkerMock{
  constructor(){this.listeners={};workers.push(this)}
  addEventListener(t,f){this.listeners[t]=f}
  removeEventListener(t){delete this.listeners[t]}
  postMessage(d){setTimeout(()=>this.listeners.message?.({data:{id:d.id,type:'audio',buffer:wav.buffer.slice(wav.byteOffset,wav.byteOffset+wav.byteLength)}}),10)}
  terminate(){}
}
class AudioMock{resume(){return Promise.reject(new Error('Web Audio blocked'))}}
const sandbox={console,URL,Blob,ArrayBuffer,performance,setTimeout,clearTimeout,queueMicrotask,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},
  navigator:{connection:{saveData:true},userActivation:{isActive:true}},location:{href:'https://example.test/swedish-yki-coach/#practice/0/listening'},
  document:{getElementById:id=>elements.get(id)||null,querySelectorAll:()=>[]},state:{voice:true},aiBusy:false,aiConnected:false,aiHealth:null,showToast(){},
  Worker:WorkerMock,AudioContext:AudioMock,window:{Worker:WorkerMock,AudioContext:AudioMock,speechSynthesis:{getVoices:()=>[],cancel(){}}}};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/avatar.js'),'utf8')+'\nthis.controller=SofiaVoice;',sandbox);
(async()=>{
 const c=sandbox.controller;c.init();
 const first=c.speak('Hej!',.76,true);
 assert.equal(await c.speak('Hej!',.76,true),false,'duplicate clicks should not restart download');
 assert.equal(await first,true);assert.equal(workers.length,1);assert.equal(audio.playbackRate,.76);assert.equal(audio.volume,1);assert.equal(audio.muted,false);
 output.value='auto';assert.equal(await c.speak('Hej!',1,true),true,'Web Audio failure falls back to HTML audio');
 assert.equal(audio.playbackRate,1);assert(stages.some(t=>t.includes('Web Audio failed')));
 output.value='direct';const pending=c.speak('Hej!',1,true);await new Promise(r=>setTimeout(r,15));c.cancelSpeech();assert.equal(await pending,false);assert.equal(audio.paused,true);
 console.log('Direct media fixture: explicit mode, duplicate-click guard, slow rate, Web Audio failure fallback and stop passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
