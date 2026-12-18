import { requireTranslationNotAborted, translateInBatches, type TranslationBatch } from './translation-batches';
import { modelCacheName, modelFiles, modelFilesSize, modelURL } from './windows-translation-model';

export async function getWindowsTranslationStatus(): Promise<'available' | 'downloadable' | 'unavailable'> {
  if (!window.isSecureContext || typeof caches === 'undefined' || typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return 'unavailable';
  try {
    const cache = await caches.open(modelCacheName);
    return (await Promise.all(modelFiles.map(([name]) => cache.match(modelURL(name))))).every(Boolean) ? 'available' : 'downloadable';
  } catch { return 'unavailable'; }
}

async function prepareModel(signal?: AbortSignal, onDownloadProgress?: (percent: number) => void) {
  const cache = await caches.open(modelCacheName);
  let downloaded = 0;
  for (const [name, bytes, hash] of modelFiles) {
    requireTranslationNotAborted(signal);
    const url = modelURL(name);
    if (!await cache.match(url)) {
      onDownloadProgress?.(Math.floor(downloaded * 100 / modelFilesSize));
      const integrity = 'sha256-' + btoa(String.fromCharCode(...(hash.match(/../g) ?? []).map((part) => parseInt(part, 16))));
      const response = await fetch(url, { integrity, signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      if (!response.ok) throw new Error('translation_model_download');
      await cache.put(url, response);
      onDownloadProgress?.(Math.floor((downloaded + bytes) * 100 / modelFilesSize));
    }
    downloaded += bytes;
  }
}

export async function translateWindowsBlocks(
  texts: readonly string[],
  signal?: AbortSignal,
  onDownloadProgress?: (percent: number) => void,
  onTranslateProgress?: (done: number, total: number) => void,
  onBatch?: TranslationBatch,
): Promise<string[]> {
  try { await prepareModel(signal, onDownloadProgress); }
  catch {
    requireTranslationNotAborted(signal);
    throw new Error('translation_model_download');
  }
  requireTranslationNotAborted(signal);
  const worker = new Worker(new URL('./windows-translation-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await translateInBatches(texts, { parts: 8, characters: 3600, partCharacters: 900 }, (parts) =>
      new Promise<string[]>((resolve, reject) => {
        const abort = () => reject(signal?.reason ?? new DOMException('Cancelled', 'AbortError'));
        const cleanup = () => signal?.removeEventListener('abort', abort);
        signal?.addEventListener('abort', abort, { once: true });
        worker.onmessage = ({ data }) => {
          cleanup();
          if (Array.isArray(data?.texts)) resolve(data.texts);
          else reject(new Error('translation_model_runtime'));
        };
        worker.onerror = () => { cleanup(); reject(new Error('translation_model_runtime')); };
        try { worker.postMessage(parts); }
        catch (error) { cleanup(); reject(error); }
      }), async (start, translated) => {
      onTranslateProgress?.(start + translated.length, texts.length);
      await onBatch?.(start, translated);
    }, signal);
  } finally {
    worker.terminate();
  }
}
