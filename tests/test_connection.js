// Fixture: distinguish local/hosted connection failures and model readiness.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const script=['browser-ai-models.js','ai.js'].map(f=>fs.readFileSync(path.join(__dirname,'../docs',f),'utf8')).join('\n');
function context(host, token=''){
 let requests=[],ctx={URL,AbortSignal,TypeError,location:{hostname:host,origin:'http://'+host+':8000',hash:'#ai'},localStorage:{getItem:()=>null},document:{addEventListener(){}},
  $:s=>s==='#aiEndpoint'?{value:'http://127.0.0.1:8000'}:s==='#aiToken'?{value:token}:null,fetch:async(url,opts)=>{requests.push({url,opts});throw new TypeError('Failed to fetch')}};
 vm.createContext(ctx);vm.runInContext(script+'\naiView=()=>{}; this.check=aiConnectOllama;this.status=()=>({error:aiError,connected:aiConnected,busy:aiBusy});',ctx);return {ctx,requests}
}
(async()=>{
 let {ctx,requests}=context('bounabyazid.github.io');
 await ctx.check();assert.equal(requests.length,0);assert.match(ctx.status().error,/session token/);
 ({ctx,requests}=context('bounabyazid.github.io','secret-fixture'));
 await ctx.check();assert.equal(requests.length,1);assert.equal(requests[0].opts.headers.Authorization,'Bearer secret-fixture');assert.match(ctx.status().error,/browser may be blocking/);
 ({ctx,requests}=context('127.0.0.1'));
 ctx.fetch=async()=>({ok:true,json:async()=>({ready:false,reachable:false,model:'qwen3:14b'})});
 await ctx.check();assert.match(ctx.status().error,/bridge is connected, but Ollama is not running/);
 ctx.fetch=async()=>({ok:true,json:async()=>({ready:false,reachable:true,model:'qwen3:14b',installed:['qwen3:8b']})});
 await ctx.check();assert.match(ctx.status().error,/qwen3:8b/);
 ctx.fetch=async()=>({ok:true,json:async()=>({ready:true,reachable:true,model:'qwen3:8b'})});
 await ctx.check();assert.equal(ctx.status().connected,true);assert.equal(ctx.status().busy,false);
 console.log('Connection fixture: hosted token, network error, Ollama offline, missing model, model ready passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
