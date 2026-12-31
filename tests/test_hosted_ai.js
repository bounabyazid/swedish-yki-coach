'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../docs',f),'utf8');
let workers=[],messages=[],requests=[];
class WorkerFixture{
 constructor(url,options){this.url=url;this.options=options;workers.push(this)}
 postMessage(m){messages.push(m);queueMicrotask(()=>{this.onmessage({data:{id:m.id,progress:50,file:'model'}});this.onmessage({data:{id:m.id,result:m.action==='load'?true:'Hej! Hur mår du?'}})})}
 terminate(){this.terminated=true}
}
const ctx={console,URL,Worker:WorkerFixture,queueMicrotask,setTimeout,clearTimeout,location:{hostname:'bounabyazid.github.io',href:'https://bounabyazid.github.io/swedish-yki-coach/#ai',hash:'#ai'},localStorage:{getItem:()=>null,setItem(){}},document:{addEventListener(){}},$:()=>null,state:{voice:false,done:{}},SofiaVoice:{active:false},fetch:async(...a)=>{requests.push(a);throw Error('Local bridge must not be used by hosted modes')}};
vm.createContext(ctx);
vm.runInContext(read('lessons.js')+'\n'+read('browser-ai.js')+'\n'+read('ai.js')+'\naiView=()=>{};this.test={connect:aiConnect,send:aiSend,choose:aiChooseProvider,memory:()=>aiMemory,status:()=>({provider:aiProvider,connected:aiConnected,busy:aiBusy,error:aiError}),guided:sofiaGuidedReply,task:sofiaPracticeTask};',ctx);
(async()=>{
 const t=ctx.test;
 assert.equal(t.status().provider,'guided');assert.equal(t.status().connected,true);
 t.choose('browser');await t.connect();assert.equal(t.status().connected,true);assert.match(workers[0].url.href,/swedish-yki-coach\/browser-ai-worker/);assert.equal(workers[0].options.type,'module');
 await t.send('Hej Sofia!');assert.equal(t.memory().history.at(-1).content,'Hej! Hur mår du?');assert.equal(messages.at(-1).action,'generate');
 assert.equal(requests.length,0);
 t.choose('guided');assert.equal(t.status().connected,true);assert.equal(workers[0].terminated,true);
 await t.send('Hej!','conversation');assert.match(t.memory().history.at(-1).content,/\?/);
 let task=t.task({level:0,skill:'listening',history:[]});assert.ok(task.swedish_audio);assert.ok(!task.task.prompt.includes(task.swedish_audio));assert.notEqual(task.task.answer_guidance,task.swedish_audio);
 let reply=t.guided({level:0,skill:'listening',mode:'feedback',history:[],message:'B',taskContext:{practice_unit:task.task.practice_unit,previous_task:'listening'}});assert.match(reply.reply,/Expected answer/);
 assert.equal(requests.length,0);
 console.log('Hosted AI fixture: browser engine, worker request, reply, no local fetch, guided fallback, protected listening task and answer feedback passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
