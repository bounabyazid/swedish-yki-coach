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
      generator ??= await pipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', {
        device: 'wasm', dtype: 'q8',
        progress_callback: (p) => {
          if (p.status === 'progress') self.postMessage({id, progress: Math.max(0, Math.min(100, Math.round(p.progress||0))), file: p.file || ''});
          else if (p.status === 'initiate' || p.status === 'done') self.postMessage({id, status: p.status, file: p.file||''});
        }
      });
      self.postMessage({id, result: true});
    } else if (action === 'generate') {
      if (!generator) throw Error('Start the browser AI first.');
      const output = await generator(messages, {max_new_tokens: 144, do_sample: true, temperature: 0.65, top_p: 0.9, return_full_text: false});
      let answer = output?.[0]?.generated_text;
      if (Array.isArray(answer)) answer = answer.filter(m=>m.role==='assistant').at(-1)?.content;
      if (typeof answer !== 'string' || !answer.trim()) throw Error('The model returned an empty reply. Try again.');
      self.postMessage({id, result: answer.trim()});
    } else throw Error('Unknown browser AI action.');
  } catch (e) { self.postMessage({id, error: String(e.message || e)}); }
};
