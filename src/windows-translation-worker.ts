import { translateWithinQuota } from './translation-batches';
import { modelCacheName, modelFiles, modelId, modelURL, revision } from './windows-translation-model';
import transformersURL from '../node_modules/@huggingface/transformers/dist/transformers.min.js?url';
import onnxModuleURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import onnxBinaryURL from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

function prepareTranslator() { return (async () => {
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
    return pipeline('translation', modelId, { revision, device: 'wasm', dtype: 'q8', local_files_only: true });
})(); }

let loading: ReturnType<typeof prepareTranslator> | undefined;
self.onmessage = async ({ data: texts }: MessageEvent<string[]>) => {
  try {
    const translator = await (loading ??= prepareTranslator());
    const result: string[] = [];
    // Marian performs best on sentences. Some sentences still exceed its
    // context, so split those again using the actual tokenizer.
    const sentences = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('en', { granularity: 'sentence' }) : undefined;
    for (const text of texts) {
      const translated: string[] = [];
      for (const { segment } of sentences?.segment(text) ?? [{ segment: text }]) {
        translated.push(await translateWithinQuota(segment, async (input) => {
          const value = (await translator(input, { num_beams: 1, max_new_tokens: 511 }))[0]?.translation_text;
          if (!value || !value.trim()) throw new Error('translation_model_runtime');
          return value;
        }, (input) => translator.tokenizer.encode(input).length <= 300, () => false));
      }
      result.push(translated.join(''));
    }
    self.postMessage({ texts: result });
  } catch {
    self.postMessage({ error: 'translation_model_runtime' });
  }
};
