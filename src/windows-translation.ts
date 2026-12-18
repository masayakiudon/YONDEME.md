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
    signal?.throwIfAborted();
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
): Promise<string[]> {
  await prepareModel(signal, onDownloadProgress);
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./windows-translation-worker.ts', import.meta.url), { type: 'module' });
    const close = () => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => { close(); reject(signal?.reason ?? new DOMException('Cancelled', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      if ('done' in data) { onTranslateProgress?.(data.done, texts.length); return; }
      close();
      if ('texts' in data) resolve(data.texts);
      else reject(new Error(data.error));
    };
    worker.onerror = () => { close(); reject(new Error('translation_model_runtime')); };
    worker.postMessage(texts);
  });
}
