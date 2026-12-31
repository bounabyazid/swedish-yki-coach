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
    const {TtsSession}=await import(RUNTIME);
    return await TtsSession.create({voiceId:VOICE,progress:({loaded,total})=>report('progress',{loaded,total})});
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
