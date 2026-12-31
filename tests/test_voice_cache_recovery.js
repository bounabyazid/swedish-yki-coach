'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
let creates=0,removed=[],sent=[],locked=[],handler;
const tts={TtsSession:{_instance:null,create:async()=>{if(tts.TtsSession._instance)throw Error('Stale failed session');if(++creates===1){tts.TtsSession._instance={failed:true};throw Error('No graph was found in the protobuf')}return {predict:async()=>({arrayBuffer:async()=>new ArrayBuffer(100)})}}},remove:async id=>removed.push(id)};
const ctx={console,ArrayBuffer,Number,navigator:{locks:{request:async(name,fn)=>{locked.push(name);return fn()}}},fixtureTTS:tts,self:{addEventListener:(name,fn)=>handler=fn,postMessage:m=>sent.push(m)}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/browser-voice-worker.js'),'utf8').replace('await import(RUNTIME)','fixtureTTS'),ctx);
(async()=>{await handler({data:{id:1,text:'Hej!'}});assert.equal(creates,2);assert.deepEqual(removed,['sv_SE-nst-medium']);assert.deepEqual(locked,['sofia-swedish-voice-cache']);assert(sent.some(x=>x.type==='status'&&x.message.includes('Repairing')));assert(sent.some(x=>x.type==='audio'));await handler({data:{id:2,text:'Tack!'}});assert.equal(creates,2);console.log('Swedish voice cache fixture: corruption recovery removes only cached voice, retries and reuses session.');})().catch(e=>{console.error(e);process.exitCode=1});
