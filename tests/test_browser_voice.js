// Fixture: no Swedish OS voice triggers the Worker, plays its audio and supports cancellation.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
let activeWorkers=[],started=0,stopped=0,rateUsed=0,stages=[],toasts=[];
class WorkerFixture{
 constructor(url,opts){assert.equal(url.pathname,'/swedish-yki-coach/browser-voice-worker.js');assert.equal(opts.type,'module');this.listeners={};activeWorkers.push(this)}
 addEventListener(type,fn){this.listeners[type]=fn} removeEventListener(type,fn){if(this.listeners[type]===fn)delete this.listeners[type]}
 postMessage(data){assert.equal(data.text,'Jag heter Sofia.');this.id=data.id;queueMicrotask(()=>this.listeners.message?.({data:{id:data.id,type:'progress',loaded:10,total:20}}));if(!this.hold)setTimeout(()=>this.listeners.message?.({data:{id:data.id,type:'audio',buffer:new ArrayBuffer(100)}}),15)}
 terminate(){stopped++}
}
const el=()=>({classList:{toggle(){},add(){}},querySelectorAll:()=>[],set textContent(value){stages.push(value)}});
const elements=new Map(['avatarEnable','avatarStatus','voiceCaption','voiceSessionState','voiceEngine','speakingIndicator','avatarStage'].map(x=>[x,el()]));
const node=()=>({connect(){},disconnect(){}});
class AudioFixture{
 constructor(){this.destination={}}
 resume(){return Promise.resolve()}
 decodeAudioData(buffer){assert.equal(buffer.byteLength,100);return Promise.resolve({})}
 createBufferSource(){let src={...node(),playbackRate:{value:1},start(){started++;rateUsed=this.playbackRate.value;setTimeout(()=>this.onended?.(),10)},stop(){}};return src}
 createGain(){return node()}
 createAnalyser(){return {...node(),fftSize:8,getFloatTimeDomainData(){}}}
}
const sandbox={console,URL,ArrayBuffer,performance,setTimeout,clearTimeout,queueMicrotask,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},navigator:{connection:{saveData:true},userActivation:{isActive:true}},location:{href:'https://example.test/swedish-yki-coach/#ai'},document:{getElementById:id=>elements.get(id)||null,querySelectorAll:()=>[]},state:{voice:true},aiBusy:false,aiConnected:false,aiHealth:null,showToast:t=>toasts.push(t),Worker:WorkerFixture,AudioContext:AudioFixture};
sandbox.window={Worker:WorkerFixture,AudioContext:AudioFixture,speechSynthesis:{getVoices:()=>[{lang:'en-US'}],cancel(){}}};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/avatar.js'),'utf8')+'\nthis.controller=SofiaVoice;',sandbox);
(async()=>{
 assert.equal(await sandbox.controller.speak('Jag heter Sofia.',0.8,true),true);assert.equal(started,1);assert.equal(rateUsed,0.8);assert.equal(activeWorkers.length,1);assert.equal(toasts.length,0);assert(stages.some(x=>x.includes('Downloading Swedish voice')));
 assert.equal(await sandbox.controller.speak('Jag heter Sofia.',1,true),true);assert.equal(activeWorkers.length,1);
 activeWorkers[0].hold=true;const pending=sandbox.controller.speak('Jag heter Sofia.',1,true);sandbox.controller.cancelSpeech();assert.equal(await pending,false);assert.equal(stopped,1);
 console.log('Browser voice fixture: automatic no-system-voice fallback, progress, WASM-worker reuse, playback rate and cancellation passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
