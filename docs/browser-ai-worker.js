// The model and runtime are downloaded once; learner prompts never leave this worker.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = 1;
let generator;
self.onmessage = async ({data}) => {
  const {id, action, messages} = data;
  try {
    if (action === 'load') {
      generator ??= await pipeline('text-generation', 'onnx-community/Qwen3-1.7B-ONNX', {
        device: 'wasm', dtype: 'q8',
        progress_callback: (p) => {
          if (p.status === 'progress') self.postMessage({id, progress: Math.max(0, Math.min(100, Math.round(p.progress||0))), file: p.file || ''});
          else if (p.status === 'initiate' || p.status === 'done') self.postMessage({id, status: p.status, file: p.file||''});
        }
      });
      self.postMessage({id, result: true});
    } else if (action === 'generate') {
      if (!generator) throw Error('Start the browser AI first.');
      let prompt = generator.tokenizer.apply_chat_template(messages, {tokenize:false, add_generation_prompt:true, enable_thinking:false});
      if (/<think>\s*$/.test(prompt)) prompt += '\n</think>\n\n';
      const output = await generator(prompt, {max_new_tokens: 80, do_sample: true, temperature: 0.6, top_p: 0.8, top_k:20, repetition_penalty:1.08, return_full_text: false});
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
