'use strict';
// Exercise the real worker routing with a mocked Transformers.js pipeline.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../docs',f),'utf8');
function makeWorker(){
 const calls=[],sent=[];
 const ctx={console,env:{backends:{onnx:{wasm:{}}}},self:{postMessage:m=>sent.push(m)},pipeline:async(task,repo,options)=>{
   calls.push({type:'pipeline',task,repo,dtype:options.dtype,device:options.device});
   options.progress_callback({status:'progress',file:'model_quantized.onnx',progress:50});
   const generate=async(prompt,opts)=>{calls.push({type:'generate',prompt,opts});return [{generated_text:'Hej! Jag heter Sofia.'}]};
   generate.tokenizer={apply_chat_template:(messages,opts)=>{calls.push({type:'template',messages,opts});return opts.enable_thinking===false?'prompt <think>\n':'plain prompt'}};
   return generate;
 }};
 vm.createContext(ctx);
 vm.runInContext(read('browser-ai-models.js')+'\n'+read('browser-ai-worker.js').replace(/^import .*;$/gm,''),ctx);
 return {ctx,calls,sent,send:async(data)=>{await ctx.self.onmessage({data});return sent.at(-1)}};
}
(async()=>{
 for(const [id,repo,thinking] of [
   ['qwen3-0.6','onnx-community/Qwen3-0.6B-ONNX',true],
   ['qwen2.5-0.5','onnx-community/Qwen2.5-0.5B-Instruct',false]
 ]){
   const w=makeWorker();
   assert.match((await w.send({id:1,action:'load',modelId:'untrusted-model'})).error,/supported/);
   assert.equal(w.calls.length,0);
   assert.equal((await w.send({id:2,action:'load',modelId:id})).result,true);
   assert.equal(w.calls[0].repo,repo);assert.equal(w.calls[0].dtype,'q8');assert.equal(w.calls[0].device,'wasm');
   assert(w.sent.some(x=>x.progress===50));
   assert.equal((await w.send({id:3,action:'generate',modelId:id,messages:[{role:'user',content:'Hej'}]})).result,'Hej! Jag heter Sofia.');
   assert.equal(w.calls[1].opts.enable_thinking,thinking?false:undefined);
   assert.equal(w.calls[2].prompt.includes('</think>'),thinking);
   const other=id==='qwen3-0.6'?'qwen2.5-0.5':'qwen3-0.6';
   assert.match((await w.send({id:4,action:'generate',modelId:other,messages:[]})).error,/selected/);
   assert.match((await w.send({id:5,action:'load',modelId:other})).error,/Restart/);
   assert.equal(w.calls.filter(x=>x.type==='pipeline').length,1);
 }
 console.log('Browser model worker fixture: allow-list, both model repositories, quantized WASM, per-model chat templates, progress, and model-mismatch rejection passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
