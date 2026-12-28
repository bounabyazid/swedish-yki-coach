// Node fixture test: verifies voice turn orchestration, not microphone audio or WebGL.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const elems=new Map();
const element=()=>({disabled:false,textContent:'',classList:{toggle(){},add(){}},querySelectorAll:()=>[],before(){for(const id of ['voiceSessionPanel','voiceSessionStart','voiceMockStart','voiceSessionStop','voiceSessionState','voiceEngine'])elems.set(id,element())}});
for(const id of ['avatarStage','avatarEnable','avatarWave','avatarStop','avatarStatus','voiceCaption','aiForm','speakingIndicator'])elems.set(id,element());
let calls=[],starts=0,stops=0,opened=0;
class Recognition {
  start(){starts++;this.onstart?.();if(starts===1){const result=[{transcript:'Jag bor i Finland.'}];result.isFinal=true;queueMicrotask(()=>{this.onresult({resultIndex:0,results:[result]});this.onend()})}}
  abort(){stops++;this.onend?.()}
}
const fakeAudio=class{resume(){return Promise.resolve()}};
const ctx={console,setTimeout,clearTimeout,performance,AbortSignal,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},location:{hash:'#ai'},navigator:{connection:{saveData:true},mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}},document:{getElementById:id=>elems.get(id)||null,querySelectorAll:()=>[],createElement:()=>element()},state:{voice:true},aiBusy:false,aiConnected:true,aiHealth:{voice_ready:false},save(){},nav(){},openCoach(){opened++},showToast(){},aiSend:async(message,mode,voice)=>{calls.push({message,mode,voice});return {spoken:true}},AudioContext:fakeAudio};
ctx.window={SpeechRecognition:Recognition,AudioContext:fakeAudio,speechSynthesis:{cancel(){}}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/avatar.js'),'utf8')+'\nthis.controller=SofiaVoice;',ctx);
async function run(){
 ctx.controller.init();ctx.controller.renderPanel();assert.equal(elems.get('voiceSessionStart').disabled,false);
 await elems.get('voiceSessionStart').onclick();
 await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(opened,1);assert.equal(calls.length,2);
 assert.equal(calls[0].mode,'conversation');assert.equal(calls[0].voice,true);
 assert.equal(calls[1].message,'Jag bor i Finland.');assert.equal(starts,2);
 elems.get('voiceSessionStop').onclick();assert.equal(ctx.controller.active,false);assert.equal(stops,1);
 await elems.get('voiceMockStart').onclick();assert.equal(calls[2].mode,'mock');assert.equal(starts,3);
 elems.get('voiceSessionStop').onclick();assert.equal(ctx.controller.active,false);
 console.log('Voice fixture: conversation prompt, transcript turn, automatic re-listen, YKI mode and stop passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
