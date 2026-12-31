/* Optional local browser neural TTS. The pinned PiperTTS web runtime downloads
 * the Swedish voice model and runs inference in this worker, not a cloud API.
 * See README.md for attribution, first-use bandwidth and limitations. */
'use strict';
const VOICE='sv_SE-nst-medium';
const RUNTIME='https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.3/+esm';
let sessionPromise=null, active=null;
function report(type,details={}){if(active!==null)self.postMessage({id:active,type,...details})}
async function getSession(){
  if(!sessionPromise)sessionPromise=(async()=>{
    const tts=await import(RUNTIME);
    const create=()=>tts.TtsSession.create({voiceId:VOICE,progress:({loaded,total})=>report('progress',{loaded,total})});
    const initialize=async()=>{
      try{return await create()}
      catch(e){
        // A truncated/corrupt downloaded model can otherwise poison retries.
        // Remove only Sofia's cached voice asset, not learner data or other voices.
        if(!/protobuf|no graph|invalid model|invalid.*onnx/i.test(String(e?.message||e))||typeof tts.remove!=='function')throw e;
        report('status',{message:'Repairing cached Swedish voice · downloading again…'});
        await tts.remove(VOICE);
        // The pinned Piper runtime caches its TtsSession instance, including
        // a rejected initialization promise. Discard that failed singleton.
        if('_instance' in tts.TtsSession)tts.TtsSession._instance=null;
        const fetchOriginal=self.fetch;
        if(typeof fetchOriginal==='function')self.fetch=async(input,init)=>{
          const url=typeof input==='string'?input:input?.url||String(input);
          if(url.includes('huggingface.co')&&url.includes(VOICE)){
            const response=await fetchOriginal.call(self,input,{...init,cache:'reload'});
            if(!response.ok||response.headers.get('content-type')?.includes('text/html'))throw Error('Swedish voice download did not return model data.');
            return response;
          }
          return fetchOriginal.call(self,input,init);
        };
        try{return await create()}finally{if(typeof fetchOriginal==='function')self.fetch=fetchOriginal}
      }
    };
    // Avoid simultaneous model downloads to the same storage file across tabs.
    return navigator.locks?.request?await navigator.locks.request('sofia-swedish-voice-cache',initialize):await initialize();
  })();
  return sessionPromise;
}
self.addEventListener('message',async event=>{
  const {id,text}=event.data||{};
  if(!Number.isInteger(id)||typeof text!=='string'||!text.trim()||text.length>3500||active!==null)return;
  active=id;
  try{
    report('status',{message:'Loading Swedish neural voice…'});
    const session=await getSession();
    report('status',{message:'Generating Swedish speech locally…'});
    const wav=await session.predict(text.trim());
    const buffer=await wav.arrayBuffer();
    if(buffer.byteLength<45)throw Error('Empty audio');
    self.postMessage({id,type:'audio',buffer},[buffer]);
  }catch(e){
    sessionPromise=null;
    report('error',{message:'Browser Swedish voice could not start.',detail:String(e?.message||e).slice(0,200)});
    console.warn('Browser TTS:',e);
  }finally{active=null}
});
