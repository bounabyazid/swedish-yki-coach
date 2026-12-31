"use strict";
// Browser-only model client; the worker keeps model loading and inference off the UI thread.
const SofiaBrowserAI=(()=>{
  let worker=null, pending=null, serial=0, readyModel=null;
  function cancel(reason='Browser AI stopped. Start it again when ready.'){
    if(worker)worker.terminate();worker=null;readyModel=null;
    if(pending){let p=pending;pending=null;clearTimeout(p.timer);p.reject(Error(reason))}
  }
  function call(action, data={}, onProgress=()=>{}){
    if(pending)return Promise.reject(Error('Browser AI is already working.'));
    if(!worker){
      try{worker=new Worker(new URL('browser-ai-worker.js?v=model-select-1',location.href),{type:'module'})}
      catch(e){return Promise.reject(e)}
      const current=worker;
      worker.onerror=()=>{if(worker===current)cancel('Browser AI failed to start. Check your internet connection, available memory and browser support, or use Guided practice.')};
      worker.onmessageerror=()=>{if(worker===current)cancel('Browser AI communication failed. Please retry.')};
      worker.onmessage=({data:m})=>{
        if(worker!==current||!pending||m.id!==pending.id)return;
        if(m.progress!==undefined||m.status){pending.onProgress(m);return}
        let p=pending;pending=null;clearTimeout(p.timer);
        if(m.error){p.reject(Error(m.error));return}
        p.resolve(m.result);
      };
    }
    return new Promise((resolve,reject)=>{
      let id=++serial;
      pending={id,resolve,reject,onProgress,timer:setTimeout(()=>cancel(action==='load'?'Model download or initialization timed out. Retry or use Guided practice.':'Browser AI took too long. Retry or use Guided practice.'),action==='load'?900000:240000)};
      try{worker.postMessage({id,action,...data})}catch(e){cancel(e.message)}
    });
  }
  async function load(modelId,onProgress){
    if(!Object.hasOwn(SofiaBrowserModels,modelId))throw Error('Choose a supported browser model.');
    if(pending)throw Error('Browser AI is already working.');
    if(readyModel===modelId)return true;
    if(worker)cancel();
    try{await call('load',{modelId},onProgress);readyModel=modelId;return true}catch(e){cancel();throw e}
  }
  async function generate(messages){if(!readyModel)throw Error('Start browser AI first.');return call('generate',{messages,modelId:readyModel})}
  return {load,generate,cancel,isReady:(modelId)=>!!readyModel&&(!modelId||readyModel===modelId)};
})();

function sofiaPracticeTask(payload){
  const level=Number(payload.level)||0, skill=['reading','listening','speaking','writing'].includes(payload.skill)?payload.skill:'speaking';
  const pool=U.filter(u=>u.level===level&&u[skill]);
  const count=payload.history.filter(m=>m.role==='user').length;
  const u=pool[count%pool.length]||U[0], e=u[skill];
  const comprehension=skill==='listening'||skill==='reading';
  const prompt=comprehension?(skill==='reading'?e.text+'\n\n':'')+e.q+'\n'+e.choices.map((x,i)=>String.fromCharCode(65+i)+'. '+x).join('\n'):e.prompt;
  return {reply:skill==='listening'?'Lyssna på texten och välj rätt svar.':skill==='reading'?'Läs texten och välj rätt svar.':'Öva på uppgiften nedan. Svara på svenska när du är klar.',
    swedish_audio:skill==='listening'?e.text:skill==='reading'?'Läs texten och välj rätt svar.':e.prompt,
    task:{skill,prompt,time_seconds:e.time||(skill==='listening'?60:120),answer_guidance:comprehension?'Listen or read again and look for the specific information.':e.help,practice_unit:U.indexOf(u)},focus:[]};
}
function sofiaGuidedReply(p){
  if((p.mode==='lesson'||p.mode==='mock')&&!p.taskContext)return sofiaPracticeTask(p);
  const recent=p.history.filter(m=>m.role==='user').length;
  const pool=U.filter(u=>u.level===Number(p.level)),u=pool[recent%pool.length]||U[0];
  const lesson=U[p.taskContext?.practice_unit];
  let reply,audio;
  if(lesson&&p.taskContext){
    const e=lesson[p.taskContext.previous_task];
    if(e?.choices){const expected=e.choices[e.a];const answer=p.message.trim().toLowerCase();const found=answer===expected.toLowerCase()||answer===String.fromCharCode(97+e.a)||answer===String(e.a+1);
      audio=found?'Bra jobbat!':'Vi går igenom svaret.';reply=audio+'\n'+ 'Expected answer: '+expected+'\n'+e.why;
    }else if(e?.criteria){audio='Jämför ditt svar med exemplet.';reply=audio+'\nSelf-check:\n'+e.criteria.join('\n')+'\nExample: '+e.model;}
  }
  if(!reply&&p.mode==='explain'){audio=u.vocab.map(v=>v[0]).join('. ');reply=u.grammar+'\n\nPractise these words:\n'+u.vocab.map(v=>v.join(' — ')).join('\n')+'\n\nWrite one sentence using a new word.'}
  if(!reply&&(p.mode==='feedback'||p.taskContext)){audio='Läs ditt svar en gång till.';reply=audio+'\nGuided self-check (not AI correction):\n• Is the verb in the correct position?\n• Do the nouns and adjectives agree?\n• Does each sentence answer the question?\n\nGrammar tip: '+u.grammar}
  if(!reply){const questions=['Vad heter du och var bor du?','Vad brukar du göra på fritiden?','Berätta om din familj eller dina vänner.','Vad tycker du om att göra på helgen?','Hur ser en vanlig dag ut för dig?','Vad skulle du vilja lära dig härnäst?'];audio=questions[recent%questions.length];reply=(recent?'Tack för ditt svar!\n':'Hej! Vi övar svenska tillsammans.\n')+audio;}
  return {reply,swedish_audio:audio,focus:[]};
}
function sofiaBrowserMessages(p,modelId){
  const level=['A1–A2','B1–B2','C1–C2'][p.level]||'A1–A2';
  const task=p.taskContext?.prompt?'\nExercise: '+String(p.taskContext.prompt).slice(0,1200):'';
  const suffix=SofiaBrowserModels[modelId]?.thinking?' /no_think':'';
  const selected=p.taskContext?'feedback':p.mode;
  const mode={conversation:'Besvara elevens fråga och ställ en enkel följdfråga.',feedback:'Rätta ett tydligt fel. Visa en korrekt mening och förklara kort.',explain:'Förklara en grammatikregel eller ett ord med ett exempel.'}[selected]||'Hjälp eleven.';
  const examples=selected==='feedback'?[{role:'user',content:'Rätta meningen: Jag bor på Helsingfors.'},{role:'assistant',content:'Säg: Jag bor i Helsingfors. Vi använder i framför en stad.'}]:selected==='explain'?[{role:'user',content:'Hur använder jag ordet brukar?'},{role:'assistant',content:'Brukar betyder att man gör något regelbundet. Jag brukar läsa på kvällen. Vad brukar du göra?'}]:[{role:'user',content:'Hej! Jag heter Sara. Vad heter du?'},{role:'assistant',content:'Hej Sara! Jag heter Sofia. Trevligt att träffas! Var bor du?'}];
  const history=p.history.slice(-4).filter(m=>['user','assistant'].includes(m.role)).map(m=>({role:m.role,content:String(m.content).slice(0,500)}));
  if(history[0]?.role==='assistant')history.shift();
  while(history.at(-1)?.role==='user')history.pop();
  return [{role:'system',content:'Du är Sofia, en svensklärare. Elevens nivå är '+level+'. '+mode+' Svara på korrekt svenska med två enkla meningar. Bedöm inte uttal. '+task+suffix},
    ...examples,...history,{role:'user',content:String(p.message).slice(0,1600)+suffix}];
}
async function sofiaBrowserReply(p,modelId){
  if((p.mode==='lesson'||p.mode==='mock')&&!p.taskContext)return sofiaPracticeTask(p);
  // Fixed comprehension tasks have known answers; score against the source rather than guessing.
  if(p.taskContext?.practice_unit!==undefined&&['listening','reading'].includes(p.taskContext.previous_task))return sofiaGuidedReply(p);
  const reply=await SofiaBrowserAI.generate(sofiaBrowserMessages(p,modelId));
  return {reply,swedish_audio:reply,focus:[]};
}
