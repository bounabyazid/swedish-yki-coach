"use strict";
const AI_STORE='sofia-ai-v2';
let aiMemory={history:[],focus:[],level:0,skill:'speaking',mode:'conversation',browserModel:'qwen3-0.6',lastTask:null,lastAudio:''};
try{const stored=JSON.parse(localStorage.getItem(AI_STORE)||'{}');aiMemory={...aiMemory,...stored}}catch(e){}
if(!Object.hasOwn(SofiaBrowserModels,aiMemory.browserModel))aiMemory.browserModel='qwen3-0.6';
const aiIsLocal=['127.0.0.1','localhost'].includes(location.hostname);
let aiEndpoint=aiIsLocal?location.origin:'http://127.0.0.1:8000';
let aiLocalAutoAttempted=false;
let aiProvider=aiIsLocal?'ollama':'guided',aiLoadProgress='',aiLoading=false;
let aiToken='',aiHealth=null,aiBusy=false,aiError='',aiDraft='',aiTimer=null,aiRemaining=0,aiContext=null,aiConnected=false;
if(!aiIsLocal){aiHealth={ready:true,model:'Guided practice',voice_ready:false};aiConnected=true}
const AI_MODES=[['conversation','Conversation'],['feedback','Correction & feedback'],['lesson','Generate a lesson'],['mock','YKI rehearsal'],['explain','Grammar & vocabulary']];
function aiSave(){try{localStorage.setItem(AI_STORE,JSON.stringify(aiMemory))}catch(e){}}
function aiHeaders(){let out={'Content-Type':'application/json'};if(aiToken)out.Authorization='Bearer '+aiToken;return out}
function verifyLocalURL(raw){let u=new URL(raw);if(!['http:','https:'].includes(u.protocol)||!['127.0.0.1','localhost'].includes(u.hostname)||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Use a local bridge address such as http://127.0.0.1:8000.');return u.origin}
function aiStopTimer(){clearInterval(aiTimer);aiTimer=null}
function aiTimerToggle(){if(aiTimer){aiStopTimer();aiView();return}if(!aiRemaining)aiRemaining=aiMemory.lastTask?.time_seconds||90;aiTimer=setInterval(()=>{aiRemaining=Math.max(0,aiRemaining-1);let display=$('#aiTimerDisplay');if(display)display.textContent=fmt(aiRemaining);if(aiRemaining===0){aiStopTimer();if($('#aiTimerButton'))$('#aiTimerButton').textContent='Restart';showToast('Practice time is up. Send your response for feedback.')}},1000);aiView()}
function aiProgress(){let p={};for(const s of SKILLS){let records=Object.values(state.done).filter((_,i)=>false);records=Object.entries(state.done).filter(([k])=>k.endsWith('-'+s.id)).map(([,v])=>v);p[s.id]={completed:records.length};if(records.length)p[s.id].accuracy=Math.round(records.reduce((n,r)=>n+(Number(r.score)||0),0)/records.length)}return p}
function aiStatus(){if(aiHealth?.ready&&aiConnected)return '<span class="pill">● '+esc(aiHealth.model)+' ready</span>';return '<span class="pill gold">'+(aiLoading?'Loading model…':aiHealth?.reachable?'Model not ready':'Not connected')+'</span>'}
async function aiConnect(){
  if(aiBusy)return;
  if(aiProvider==='ollama')return aiConnectOllama();
  aiError='';aiHealth=null;aiConnected=false;
  if(aiProvider==='guided'){aiHealth={ready:true,model:'Guided practice',voice_ready:false};aiConnected=true;aiView();return}
  aiBusy=true;aiLoading=true;aiLoadProgress='Preparing the model…';aiView();
  try{
    await SofiaBrowserAI.load(aiMemory.browserModel,p=>{aiLoadProgress=p.progress===undefined?'Preparing '+(p.file||'model'):'Downloading '+(p.file||'model')+' · '+p.progress+'%';const el=$('#aiBrowserProgress');if(el)el.textContent=aiLoadProgress});
    aiHealth={ready:true,model:'Browser AI · '+SofiaBrowserModels[aiMemory.browserModel].label,voice_ready:false};aiConnected=true;
  }catch(e){aiError='Browser AI: '+e.message+' You can use Guided practice without downloading an AI model.'}
  finally{aiBusy=false;aiLoading=false;aiLoadProgress='';if(location.hash==='#ai')aiView()}
}
function aiChooseProvider(value){
  if(aiBusy||SofiaVoice.active||!['browser','guided','ollama'].includes(value)||value===aiProvider)return;
  SofiaBrowserAI.cancel();aiProvider=value;aiHealth=null;aiConnected=false;aiError='';aiView();
  if(value==='guided')aiConnect();
}
function aiChooseBrowserModel(value){
  if(aiProvider!=='browser'||aiBusy||SofiaVoice.active||!Object.hasOwn(SofiaBrowserModels,value)||value===aiMemory.browserModel)return;
  SofiaBrowserAI.cancel();aiMemory.browserModel=value;aiHealth=null;aiConnected=false;aiError='';aiLoadProgress='';aiSave();aiView();
}
function aiBrowserStop(){SofiaBrowserAI.cancel();aiConnected=false;aiHealth=null}
async function aiConnectOllama(){
  aiError='';let el=$('#aiEndpoint'),tok=$('#aiToken');if(el)try{aiEndpoint=verifyLocalURL(el.value)}catch(e){aiError=e.message;aiView();return}if(tok)aiToken=tok.value.trim();
  if(!aiIsLocal&&!aiToken){aiError='GitHub Pages needs a running local bridge and its session token. Use Open local Sofia for the simplest setup.';aiHealth=null;aiConnected=false;aiView();return}
  aiHealth=null;aiConnected=false;aiBusy=true;aiView();
  try{const response=await fetch(aiEndpoint+'/api/health',{headers:aiToken?{Authorization:'Bearer '+aiToken}:{},signal:AbortSignal.timeout(7000)});let j=await response.json();if(!response.ok)throw Error(j.error||'Connection failed.');aiHealth=j;aiConnected=!!j.ready;if(!j.ready)aiError=j.reachable?'Local bridge is connected. Ollama is running, but '+j.model+' is not installed. Installed models: '+((j.installed||[]).join(', ')||'none')+'. Run: ollama pull '+j.model+', or restart Sofia with an installed model.':'Local bridge is connected, but Ollama is not running. Start Ollama, then click Connect / check model.'}
  catch(e){
    if(e instanceof TypeError||e.name==='TimeoutError'||e.name==='AbortError'){
      aiError=aiIsLocal?'The local bridge did not respond. Keep the Sofia terminal open and check the backend address.':'The browser could not reach the local bridge. Start Sofia on your computer, then use Open local Sofia. If the local page works but this connection fails, the browser may be blocking requests from GitHub Pages to localhost.';
    }else{aiError='Bridge response: '+e.message+(aiIsLocal?'':' Check that the session token is current and the bridge was started with the GitHub origin.')}
  }
  finally{aiBusy=false;if(location.hash==='#ai')aiView()}
}
const AI_QUICK=[
['conversation','Start a Swedish conversation at my current level. Ask me one question at a time and correct my mistakes.'],
['lesson','Make a new exercise in my weakest skill at my current level.'],
['mock','Give me a new timed YKI-style practice task. Do not reveal the answer.'],
['explain','Teach me a useful grammar point at my current level, then ask me to use it.']
];
function aiView(){
 const last=aiMemory.lastTask;
 const model=SofiaBrowserModels[aiMemory.browserModel];
 const modelPicker='<label class="label-small" for="aiBrowserModel">Browser AI model</label><select id="aiBrowserModel" '+(aiBusy?'disabled':'')+'>'+Object.entries(SofiaBrowserModels).map(([id,m])=>'<option value="'+esc(id)+'" '+(aiMemory.browserModel===id?'selected':'')+'>'+esc(m.label)+' · ~'+m.size+' MB'+(id==='qwen3-0.6'?' (recommended)':' (smaller)')+'</option>').join('')+'</select><p class="caption">'+esc(model.description)+' First use downloads about '+model.size+' MB plus runtime. Replies are generated privately on your device. Both options are experimental and can produce incorrect Swedish; use guided practice for verified exercises.</p>';
 const setup=aiIsLocal?'<p class="caption">Keep the local Sofia terminal open. No bridge token is needed on this local page.</p>':'<div class="tip"><b>Run the AI tutor locally (recommended)</b><p>GitHub Pages cannot run Python or Ollama. Download and extract Sofia, install Python and Ollama if needed, then double-click start_windows.bat.</p><div class="row"><a class="outline small" href="https://github.com/bounabyazid/swedish-yki-coach/archive/refs/heads/main.zip">Download Sofia ZIP</a><a class="primary small" href="'+esc(aiEndpoint)+'/#ai" target="_blank" rel="noopener">Open local Sofia</a><a href="'+esc(aiEndpoint)+'/api/health" target="_blank" rel="noopener">Check bridge</a></div><p class="caption">To use the hosted page instead, start the bridge with <code>python backend/server.py --github-origin https://bounabyazid.github.io</code> and enter the temporary token below. Never share the token.</p></div>';
 const engine=aiProvider==='ollama'?((!aiConnected?setup:'')+'<details '+(!aiConnected?'open':'')+'><summary>Connection settings</summary><div class="grid-2"><label><span class="label-small">Backend address</span><input id="aiEndpoint" type="url" value="'+esc(aiEndpoint)+'" placeholder="http://127.0.0.1:8000"></label><label><span class="label-small">Bridge token (GitHub Pages only)</span><input id="aiToken" type="password" value="'+esc(aiToken)+'" autocomplete="off" placeholder="Token printed by local server"></label></div><div class="row"><button id="aiConnectBtn" class="primary" '+(aiBusy?'disabled':'')+'>'+(aiBusy?'Connecting or generating…':'Connect / check model')+'</button><span class="caption">Recommended models: qwen3:14b or qwen3:8b. Change with --model when starting Python.</span></div></details>'):aiProvider==='guided'?'<p class="caption">Built-in Swedish exercises and scripted conversation prompts. Guided practice does not generate AI corrections.</p><button id="aiConnectBtn" class="primary" '+(aiConnected?'disabled':'')+'>'+(aiConnected?'Ready to practise':'Start guided practice')+'</button>':modelPicker+'<div class="row"><button id="aiConnectBtn" class="primary" '+(aiBusy||aiConnected?'disabled':'')+'>'+(aiConnected?'Browser AI ready':aiLoading?'Loading…':'Start browser AI')+'</button>'+(aiBusy?'<button class="outline small" id="aiCancelBrowser">Stop AI</button>':'<button class="outline small" id="aiGuidedNow">Use guided practice now</button>')+'</div><p class="caption" id="aiBrowserProgress" role="status">'+esc(aiLoadProgress)+'</p>';
 const history=aiMemory.history.length?aiMemory.history.map(x=>'<div class="ai-message '+(x.role==='user'?'ai-user':'ai-assistant')+'"><div class="ai-who">'+(x.role==='user'?'You':'Sofia')+'</div><div class="ai-text">'+esc(x.content)+'</div>'+(x.role==='assistant'&&x.audio?'<button class="outline small" data-say="'+esc(x.audio)+'" aria-label="Hear Swedish example">🔊 Hear Swedish</button>':'')+'</div>').join(''):'<div class="ai-message ai-assistant"><div class="ai-who">Sofia</div><div class="ai-text">Hej! Let’s practise. I can correct your sentences, design fresh exercises, role-play, and help you improve at your level. Choose a coaching mode above to begin.</div></div>';
 $('#main').innerHTML=title('AI tutor · Sofia','Practise Swedish with Sofia directly on this website.')+
 '<div class="card ai-connect"><div class="row spread"><div><h3>Choose your coach</h3><span class="caption">No local server needed for the hosted options.</span></div>'+aiStatus()+'</div><label class="label-small" for="aiProvider">Coaching engine</label><select id="aiProvider" '+(aiBusy?'disabled':'')+'><option value="browser" '+(aiProvider==='browser'?'selected':'')+'>Browser AI (experimental, free)</option><option value="guided" '+(aiProvider==='guided'?'selected':'')+'>Guided practice (instant, no AI model)</option><option value="ollama" '+(aiProvider==='ollama'?'selected':'')+'>Local Ollama (optional, larger model)</option></select>'+engine+'<div role="alert" class="ai-error '+(!aiError?'hide':'')+'">'+esc(aiError)+'</div></div>'+
 '<div class="card ai-chat" style="margin-top:14px"><div class="row spread"><h3>Live session</h3><button id="aiReset" class="outline small" '+(aiBusy?'disabled':'')+'>Clear chat & memory</button></div><div class="grid-2 ai-options"><label><span class="label-small">Target level</span><select id="aiLevel">'+LEVELS.map((l,i)=>'<option value="'+i+'" '+(aiMemory.level===i?'selected':'')+'>'+l.english+' · '+l.cefr+'</option>').join('')+'</select></label><label><span class="label-small">Skill</span><select id="aiSkill">'+SKILLS.map(s=>'<option value="'+s.id+'" '+(aiMemory.skill===s.id?'selected':'')+'>'+s.name+'</option>').join('')+'</select></label></div><label class="label-small">Coaching mode</label><div class="tabbar ai-modes">'+AI_MODES.map(([id,n])=>'<button data-ai-mode="'+id+'" class="'+(aiMemory.mode===id?'active':'')+'" '+(aiBusy?'disabled':'')+'>'+n+'</button>').join('')+'</div><div class="ai-chat-log" id="aiLog" aria-live="polite">'+history+(aiBusy?'<div class="ai-message ai-assistant"><div class="ai-who">Sofia</div><div class="ai-text">Working on your response…</div></div>':'')+'</div>'+
 (last?'<div class="ai-task"><div class="row spread"><span class="pill">Practice · '+esc(last.skill)+' practice</span><span class="timer"><span id="aiTimerDisplay">'+fmt(aiRemaining||last.time_seconds)+'</span> <button class="outline small" id="aiTimerButton">'+(aiTimer?'Pause':'Start timer')+'</button></span></div><h3>'+esc(last.prompt)+'</h3>'+(last.skill==='listening'&&aiMemory.lastAudio?'<button class="primary" data-say="'+esc(aiMemory.lastAudio)+'">▶ Play listening passage</button>':'')+(last.answer_guidance?'<details><summary>Hint</summary><p>'+esc(last.answer_guidance)+'</p></details>':'')+'<p class="caption">Type your answer below. For a speaking task you may dictate it; feedback on a transcript does not assess pronunciation.</p></div>':'')+
 '<div class="ai-prompts">'+AI_QUICK.map(([mode,p],i)=>'<button data-ai-quick="'+i+'" class="outline small" '+(!aiConnected||aiBusy?'disabled':'')+'>'+['Role-play','New exercise','Timed YKI task','Grammar lesson'][i]+'</button>').join('')+'</div><form id="aiForm"><label for="aiInput" class="label-small">Your Swedish response or question</label><textarea id="aiInput" placeholder="Skriv på svenska, or ask for help in English…">'+esc(aiDraft)+'</textarea><div class="row spread"><button type="button" class="outline small" id="aiDictate" '+(aiBusy?'disabled':'')+'>🎙 Dictate Swedish</button><button type="submit" class="primary" '+(!aiConnected||aiBusy?'disabled':'')+'>'+(aiBusy?'Generating…':'Send to Sofia')+'</button></div></form></div>'+
 '<div class="card" style="margin-top:14px"><h3>Personal learning memory</h3><p class="caption">Your recent conversation, practice progress and focus targets are saved in this browser. Delete the memory using the button above.</p>'+(aiMemory.focus.length?'<ul class="steps">'+aiMemory.focus.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p class="caption">No individual learning targets yet. Complete a live coaching session to identify them.</p>')+'<div class="tip">AI feedback is a study aid, not an official YKI evaluation. Models can make mistakes, especially with advanced Swedish, idioms and register. Verify important corrections against trusted Swedish-language sources.</div></div>';
 $('#aiConnectBtn').onclick=aiConnect;
 $('#aiProvider').onchange=e=>aiChooseProvider(e.target.value);
 if($('#aiBrowserModel'))$('#aiBrowserModel').onchange=e=>aiChooseBrowserModel(e.target.value);
 if($('#aiCancelBrowser'))$('#aiCancelBrowser').onclick=aiBrowserStop;
 if($('#aiGuidedNow'))$('#aiGuidedNow').onclick=()=>aiChooseProvider('guided');
 if($('#aiEndpoint'))$('#aiEndpoint').onchange=e=>{try{aiEndpoint=verifyLocalURL(e.target.value)}catch(err){aiError=err.message}};
 if($('#aiToken'))$('#aiToken').oninput=e=>{aiToken=e.target.value}
 $('#aiLevel').onchange=e=>{aiMemory.level=Number(e.target.value);aiSave()};
 $('#aiSkill').onchange=e=>{aiMemory.skill=e.target.value;aiSave()};
 $('#aiInput').oninput=e=>{aiDraft=e.target.value};
 $('#aiForm').onsubmit=e=>{e.preventDefault();SofiaVoice.unlockAudio();aiSend(aiDraft)};
 $('#aiReset').onclick=()=>{if(aiBusy)return;if(!confirm('Clear AI chat, focus targets and generated task on this browser?'))return;aiMemory.history=[];aiMemory.focus=[];aiMemory.lastTask=null;aiMemory.lastAudio='';aiContext=null;aiDraft='';aiStopTimer();aiSave();aiView()};
 $('#aiDictate').onclick=aiDictation;
 if($('#aiTimerButton'))$('#aiTimerButton').onclick=aiTimerToggle;
 SofiaVoice.renderPanel();
 $('#aiLog').scrollTop=$('#aiLog').scrollHeight;
 if(aiIsLocal&&aiProvider==='ollama'&&!aiLocalAutoAttempted&&!aiBusy&&!aiConnected){
   aiLocalAutoAttempted=true;queueMicrotask(()=>{if(location.hash==='#ai'&&!aiBusy&&!aiConnected)aiConnect()});
 }
}
async function aiSend(raw,overrideMode,voiceTurn=false){
  let message=(raw||'').trim();if(!message||aiBusy||(SofiaVoice.active&&!voiceTurn))return;
  if(!aiConnected){aiError='Start a coaching engine first. Your draft is still here.';aiDraft=message;aiView();return}
  aiError='';aiBusy=true;aiDraft='';let engine=aiProvider==='browser'?SofiaBrowserModels[aiMemory.browserModel].historyKey:aiProvider;let history=aiMemory.history.filter(m=>aiProvider!=='browser'||m.engine===engine).slice(-10).map(({role,content})=>({role,content}));aiMemory.history.push({role:'user',content:message,engine});
  let context=aiContext|| (aiMemory.lastTask&&(!overrideMode||voiceTurn)?{prompt:aiMemory.lastTask.prompt,previous_task:aiMemory.lastTask.skill,practice_unit:aiMemory.lastTask.practice_unit}:null);
  const payload={message,history,voice_turn:voiceTurn,level:aiMemory.level,skill:voiceTurn?'speaking':aiMemory.skill,mode:overrideMode||aiMemory.mode,progress:aiProgress(),focus:aiMemory.focus,taskContext:context};
  aiSave();aiView();
  try{
    let j;
    if(aiProvider==='browser')j=await sofiaBrowserReply(payload,aiMemory.browserModel);
    else if(aiProvider==='guided')j=sofiaGuidedReply(payload);
    else {let response=await fetch(aiEndpoint+'/api/coach',{method:'POST',headers:aiHeaders(),body:JSON.stringify(payload),signal:AbortSignal.timeout(250000)});j=await response.json();if(!response.ok)throw Error(j.error||'Invalid model response.')}
    if(!j?.reply)throw Error('Invalid model response.');

    const protectedAudio=j.task?.skill==='listening'?'':j.swedish_audio;
    aiMemory.history.push({role:'assistant',content:j.reply,audio:protectedAudio||'',engine});aiMemory.history=aiMemory.history.slice(-40);
    aiMemory.focus=[...new Set([...(j.focus||[]),...aiMemory.focus])].slice(0,8);
    if(j.task){aiMemory.lastTask=j.task;aiMemory.lastAudio=j.swedish_audio||'';aiRemaining=j.task.time_seconds;aiStopTimer()}
    else if(context){aiMemory.lastTask=null;aiMemory.lastAudio='';aiStopTimer()}
    aiContext=null;aiSave();
    if(protectedAudio&&state.voice&&location.hash==='#ai'&&(!voiceTurn||SofiaVoice.active)){aiView();const spoken=await speak(protectedAudio);return {ok:true,spoken}}
    return {ok:true,spoken:false};
  }catch(e){if(aiProvider==='browser'&&!SofiaBrowserAI.isReady()){aiConnected=false;aiHealth=null}aiError=e.message;aiDraft=message;aiMemory.history.pop();aiSave();return {ok:false,spoken:false}}
  finally{aiBusy=false;if(location.hash==='#ai')aiView()}
}
function aiDictation(){
  if(SofiaVoice.active)return;
  const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){showToast('Swedish dictation is not supported. Use your keyboard.');return}
  const rec=new R(),btn=$('#aiDictate');rec.lang='sv-SE';rec.continuous=false;rec.interimResults=false;btn.textContent='Listening…';rec.onresult=e=>{aiDraft=(aiDraft+' '+e.results[0][0].transcript).trim();if($('#aiInput'))$('#aiInput').value=aiDraft};rec.onerror=()=>showToast('Dictation was unavailable.');rec.onend=()=>{if($('#aiDictate'))$('#aiDictate').textContent='🎙 Dictate Swedish'};try{rec.start()}catch(e){showToast('Could not start dictation.');btn.textContent='🎙 Dictate Swedish'}
}
function sendPracticeToAI(i,sid,response){
  if(!response.trim()){showToast('Enter a written response or transcript first.');return}
  const u=U[i];aiMemory.level=u.level;aiMemory.skill=sid;aiMemory.mode='feedback';aiContext={topic:u.title,prompt:u[sid].prompt,response};
  aiDraft='Please correct my response to this YKI-style '+sid+' task. Explain the specific errors and strengths, then create a follow-up exercise.\n\n'+response;aiSave();go('ai');
}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.aiMode){aiMemory.mode=b.dataset.aiMode;aiSave();aiView()}if(b.dataset.aiQuick!==undefined){let pair=AI_QUICK[Number(b.dataset.aiQuick)];aiMemory.mode=pair[0];SofiaVoice.unlockAudio();aiSend(pair[1],pair[0])}});
