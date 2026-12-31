"use strict";
// Shared, allow-listed model catalog for the classroom UI and inference worker.
// Sizes are approximate quantized ONNX weights, excluding tokenizer and runtime.
globalThis.SofiaBrowserModels=Object.freeze({
  'qwen3-0.6':Object.freeze({
    label:'Qwen3 0.6B',repo:'onnx-community/Qwen3-0.6B-ONNX',size:618,dtype:'q8',thinking:true,historyKey:'browser-qwen3-0.6-v2',
    description:'Recommended lightweight model for Swedish practice.'
  }),
  'qwen2.5-0.5':Object.freeze({
    label:'Qwen2.5 0.5B',repo:'onnx-community/Qwen2.5-0.5B-Instruct',size:512,dtype:'q8',thinking:false,historyKey:'browser-qwen2.5-0.5-v1',
    description:'Smaller download and fewer parameters; Swedish replies may be less reliable.'
  })
});
