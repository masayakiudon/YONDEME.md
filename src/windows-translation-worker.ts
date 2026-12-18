import { modelCacheName, modelFiles, modelId, modelURL, revision } from './windows-translation-model';
import transformersURL from '../node_modules/@huggingface/transformers/dist/transformers.min.js?url';
import onnxModuleURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import onnxBinaryURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

self.onmessage = async ({ data: texts }: MessageEvent<string[]>) => {
  try {
    const { env, pipeline } = await import(/* @vite-ignore */ transformersURL) as typeof import('@huggingface/transformers');
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.useBrowserCache = false;
    const cache = await caches.open(modelCacheName);
    const prefix = '/translation-model/' + modelId + '/';
    env.localModelPath = '/translation-model/';
    const onnxModule = new URL(onnxModuleURL, location.href);
    const onnxBinary = new URL(onnxBinaryURL, location.href);
    env.fetch = async (input, init) => {
      const url = new URL(input, location.origin);
      if (url.href === onnxModule.href || url.href === onnxBinary.href) return fetch(url, init);
      const name = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : '';
      if (url.origin !== location.origin || !modelFiles.some(([file]) => file === name)) return new Response(null, { status: 404 });
      return await cache.match(modelURL(name)) ?? new Response(null, { status: 404 });
    };
    const wasm = env.backends.onnx?.wasm;
    if (!wasm) throw new Error('translation_model_runtime');
    wasm.numThreads = 1;
    wasm.wasmPaths = { mjs: onnxModule, wasm: onnxBinary };
    const translator = await pipeline('translation', modelId, { revision, device: 'wasm', dtype: 'q8', local_files_only: true });
    const result: string[] = [];
    // Marian is a sentence translation model. Reflow large prose blocks into sentence-sized
    // requests and enforce input/output token ceilings rather than silently truncating text.
    const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
    for (const text of texts) {
      const translated: string[] = [];
      for (const { segment } of sentences.segment(text)) {
        if (translator.tokenizer.encode(segment).length > 450) throw new Error('translation_input_too_long');
        const value = (await translator(segment, { num_beams: 1, max_new_tokens: 511 }))[0]?.translation_text;
        if (!value || !value.trim()) throw new Error('translation_model_runtime');
        translated.push(value.trim());
      }
      result.push(translated.join(''));
      self.postMessage({ done: result.length });
    }
    self.postMessage({ texts: result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error && error.message === 'translation_input_too_long'
      ? error.message : 'translation_model_runtime' });
  }
};
