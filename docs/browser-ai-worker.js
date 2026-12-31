// The model and runtime are downloaded once; learner prompts never leave this worker.
import './browser-ai-models.js?v=model-select-1';
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = 1;
let generator, loadedModel=null;
self.onmessage = async ({data}) => {
  const {id, action, messages, modelId} = data;
  try {
    if (action === 'load') {
      if(!Object.hasOwn(SofiaBrowserModels,modelId))throw Error('Choose a supported browser model.');
      const model=SofiaBrowserModels[modelId];
      if(generator&&loadedModel!==modelId)throw Error('Restart the browser worker before changing models.');
      generator ??= await pipeline('text-generation', model.repo, {
        device: 'wasm', dtype: model.dtype,
        progress_callback: (p) => {
          if (p.status === 'progress') self.postMessage({id, progress: Math.max(0, Math.min(100, Math.round(p.progress||0))), file: p.file || ''});
          else if (p.status === 'initiate' || p.status === 'done') self.postMessage({id, status: p.status, file: p.file||''});
        }
      });
      loadedModel=modelId;
      self.postMessage({id, result: true});
    } else if (action === 'generate') {
      if (!generator||loadedModel!==modelId) throw Error('Start the selected browser AI model first.');
      const thinking=SofiaBrowserModels[loadedModel].thinking;
      let prompt = generator.tokenizer.apply_chat_template(messages, {tokenize:false, add_generation_prompt:true,...(thinking?{enable_thinking:false}:{})});
      if (thinking&&/<think>\s*$/.test(prompt)) prompt += '\n</think>\n\n';
      const output = await generator(prompt, {max_new_tokens: 80, do_sample: false, repetition_penalty:1.08, return_full_text: false});
      let answer = output?.[0]?.generated_text;
      if (Array.isArray(answer)) answer = answer.filter(m=>m.role==='assistant').at(-1)?.content;
      if(typeof answer==='string'){
        answer=answer.replace(/<think>[\s\S]*?<\/think>/g,'').trim();
        if(answer.includes('</think>'))answer=answer.split('</think>').at(-1).trim();
        if(answer.includes('<think>'))throw Error('The model did not finish its answer. Try a shorter question.');
      }
      if (typeof answer !== 'string' || !answer.trim()) throw Error('The model returned an empty reply. Try again.');
      self.postMessage({id, result: answer.trim()});
    } else throw Error('Unknown browser AI action.');
  } catch (e) { self.postMessage({id, error: (typeof e==='number'?'The model could not initialize in this browser (runtime error '+e+').':String(e.message || e))}); }
};
