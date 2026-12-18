import { invoke, isTauri } from '@tauri-apps/api/core';
import { requireTranslationNotAborted, translateInBatches, translateWithinQuota, type TranslationBatch } from './translation-batches.ts';

export class OfflineTranslationError extends Error {}

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type Pair = { sourceLanguage: string; targetLanguage: string };
type BrowserTranslator = {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>;
  inputQuota?: number;
  measureInputUsage?(input: string): Promise<number>;
  destroy?(): void;
};
type BrowserTranslateAPI = {
  availability(pair: Pair): Promise<Availability>;
  create(pair: Pair & { signal?: AbortSignal; monitor(target: EventTarget): void }): Promise<BrowserTranslator>;
};

const pair = { sourceLanguage: 'en', targetLanguage: 'ja' };
const translating = (done: number, total: number) => `英語から日本語に翻訳中…（${done}/${total}）`;
const unsupported = () => new OfflineTranslationError(/Windows/i.test(navigator.userAgent) && isTauri()
  ? 'この環境では端末内翻訳を利用できません。対応ブラウザでWeb版をお試しください。'
  : 'この端末またはブラウザでは端末内翻訳を利用できません。');

function browserAPI() {
  return (globalThis as typeof globalThis & { Translator?: BrowserTranslateAPI }).Translator;
}

function downloadError() {
  return new OfflineTranslationError('翻訳モデルを準備できませんでした。初回はインターネット接続が必要です。接続や端末の空き容量を確認してください。');
}

const androidTranslationMessages = {
  ARGS: 'Androidの翻訳エンジンに本文を渡せませんでした。',
  INIT: 'Androidの翻訳エンジンを起動できませんでした。',
  PREPARE: 'Androidの翻訳モデルを準備できませんでした。初回のモデル取得には通信が必要です。',
  INFER: 'Androidの翻訳エンジンが本文を処理できませんでした。',
  RESPONSE: 'Androidの翻訳エンジンから訳文を受け取れませんでした。',
  BUSY: '別のAndroid翻訳処理が終わっていません。',
  STATUS: 'Androidの翻訳モデルの状態を確認できませんでした。',
  BRIDGE: 'Androidの翻訳エンジンとのやり取りに失敗しました。',
} as const;

/** Never show raw SDK or bridge errors: they can include document text or paths. */
export function androidTranslationError(error: unknown): OfflineTranslationError {
  let message = typeof error === 'string' ? error : '';
  if (!message && error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    message = error.message;
  }
  const match = /\bANDROID_TRANSLATION_(ARGS|INIT|PREPARE|INFER|RESPONSE|BUSY|STATUS)(?:_(POST|STATE|NULL|ARGUMENT|SECURITY|LINK|OTHER|CONTEXT|FACTORY|CLIENT))?(?::(\d{1,5}))?\b/.exec(message);
  const stage = (match?.[1] as keyof typeof androidTranslationMessages | undefined) ??
    (message === 'translation_result_mismatch' ? 'RESPONSE' : 'BRIDGE');
  return new OfflineTranslationError(`${androidTranslationMessages[stage]} [A-${stage}${match?.[2] ? '-' + match[2] : ''}${match?.[3] ? '/' + match[3] : ''}]`);
}

// Browser APIs can leave a promise pending even after cancellation. Bound each
// stage independently and return control to the UI without waiting for Chrome.
function guardBrowserCall<T>(
  run: (signal: AbortSignal, heartbeat: () => void) => Promise<T>,
  parent: AbortSignal | undefined, milliseconds: number, timeout: OfflineTranslationError,
  disposeLate?: (value: T) => void,
): Promise<T> {
  requireTranslationNotAborted(parent);
  const local = new AbortController();
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    let settled = false;
    const finish = () => {
      if (settled) return false;
      settled = true;
      clearTimeout(timer);
      parent?.removeEventListener('abort', cancel);
      return true;
    };
    const fail = (error: unknown, abort: boolean) => {
      if (!finish()) return;
      if (abort) local.abort(error);
      reject(error);
    };
    const cancel = () => fail(parent?.reason ?? new DOMException('Cancelled', 'AbortError'), true);
    const heartbeat = () => {
      if (settled) return;
      clearTimeout(timer);
      timer = setTimeout(() => fail(timeout, true), milliseconds);
    };
    parent?.addEventListener('abort', cancel, { once: true });
    heartbeat();
    // Invoke now, rather than in a later task, to retain the user's click activation.
    try {
      run(local.signal, heartbeat).then(
        (value) => { if (finish()) resolve(value); else disposeLate?.(value); },
        (error) => fail(error, false),
      );
    } catch (error) {
      fail(error, false);
    }
  });
}

async function translateBrowser(
  texts: string[], progress: (message: string) => void, api: BrowserTranslateAPI,
  onBatch: TranslationBatch, signal?: AbortSignal,
) {
  const checkError = new OfflineTranslationError(
    'ブラウザーから翻訳モデルの確認結果が返りませんでした。ブラウザーを更新するか、対応する別の環境でお試しください。 [W-STATUS]');
  let state: Availability;
  try {
    state = await guardBrowserCall(() => api.availability(pair), signal, 10_000, checkError);
  } catch {
    requireTranslationNotAborted(signal);
    throw checkError;
  }
  requireTranslationNotAborted(signal);
  if (state === 'unavailable') throw unsupported();
  if (state !== 'available') progress('翻訳モデルを準備中…（初回はダウンロード）');
  let translator: BrowserTranslator;
  try {
    let lastLoaded = -1;
    translator = await guardBrowserCall((setupSignal, heartbeat) => api.create({
      ...pair,
      signal: setupSignal,
      monitor(target) {
        target.addEventListener('downloadprogress', (event) => {
          if (setupSignal.aborted || signal?.aborted) return;
          const { loaded, total } = event as ProgressEvent;
          if (loaded > lastLoaded) {
            lastLoaded = loaded;
            heartbeat();
          }
          const fraction = total > 0 ? loaded / total : loaded;
          const percent = Number.isFinite(fraction) ? Math.max(0, Math.min(100, Math.round(fraction * 100))) : 0;
          progress(`翻訳モデルをダウンロード中… ${percent}%`);
        });
      },
    }), signal, 90_000, new OfflineTranslationError(
      '翻訳モデルの準備が進まなかったため中止しました。接続と空き容量を確認して、もう一度お試しください。 [W-MODEL]'),
    (late) => { try { late.destroy?.(); } catch { /* Already closed by the browser. */ } });
  } catch (error) {
    requireTranslationNotAborted(signal);
    if (error instanceof OfflineTranslationError) throw error;
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      throw new OfflineTranslationError('ブラウザーが翻訳の開始を許可しませんでした。翻訳ボタンからもう一度お試しください。 [W-PERMISSION]');
    }
    throw downloadError();
  }
  const inferenceTimeout = new OfflineTranslationError('ブラウザーの翻訳処理から応答がありませんでした。 [W-INFER]');
  progress(translating(0, texts.length));
  try {
    return await translateInBatches(texts, { parts: 8, characters: 6000, partCharacters: 1800 },
      async (parts) => {
        const output: string[] = [];
        for (const part of parts) {
          output.push(await translateWithinQuota(part,
            (text) => guardBrowserCall((inferenceSignal) => translator.translate(text, { signal: inferenceSignal }),
              signal, 45_000, inferenceTimeout),
            async (text) => !translator.measureInputUsage || !Number.isFinite(translator.inputQuota) ||
              await guardBrowserCall(() => translator.measureInputUsage!(text), signal, 10_000, inferenceTimeout) <= translator.inputQuota!,
            (error) => typeof error === 'object' && error !== null && 'name' in error && error.name === 'QuotaExceededError',
            signal));
        }
        return output;
      }, onBatch, signal);
  } finally {
    translator.destroy?.();
  }
}

export async function translateOffline(
  texts: string[], progress: (message: string) => void, onBatch?: TranslationBatch, signal?: AbortSignal,
): Promise<string[]> {
  requireTranslationNotAborted(signal);
  if (!texts.length) return [];
  const report: TranslationBatch = async (start, translated) => {
    requireTranslationNotAborted(signal);
    progress(translating(start + translated.length, texts.length));
    await onBatch?.(start, translated);
  };
  if (!isTauri()) {
    const api = browserAPI();
    if (!api) throw unsupported();
    return translateBrowser(texts, progress, api, report, signal);
  }

  // Standalone Edge and the WebView2 embedded in the Windows app are distinct.
  if (import.meta.env?.MODE === 'windows') {
    const { getWindowsTranslationStatus, translateWindowsBlocks } = await import('./windows-translation');
    const status = await getWindowsTranslationStatus();
    if (status === 'unavailable') throw unsupported();
    progress(status === 'available' ? '英語から日本語に翻訳中…' : '翻訳モデルをダウンロード中…（約253 MB）');
    return translateWindowsBlocks(texts, signal,
      (percent) => progress(`翻訳モデルをダウンロード中… ${percent}%`),
      undefined, report)
      .catch((error: unknown) => {
        requireTranslationNotAborted(signal);
        if (error instanceof Error && error.message === 'translation_model_download') throw downloadError();
        throw error;
      });
  }
  if (/Windows/i.test(navigator.userAgent)) throw unsupported();
  progress('翻訳モデルを準備中…（初回はダウンロード）');
  {
    try {
      const { status } = await invoke<{ status: Availability }>('translate_document_status');
      requireTranslationNotAborted(signal);
      if (status === 'available') progress('英語から日本語に翻訳中…');
      else if (status === 'unavailable') throw unsupported();
    } catch (error) {
      requireTranslationNotAborted(signal);
      if (error instanceof OfflineTranslationError) throw error;
    }
  }
  const android = /Android/i.test(navigator.userAgent);
  const limits = android
    ? { parts: 12, characters: 5500, partCharacters: 1200 }
    : { parts: 24, characters: 10000, partCharacters: 2000 };
  try {
    return await translateInBatches(texts, limits, async (parts) => {
      const result = await invoke<{ texts?: string[] } | null>('translate_document_blocks', { texts: parts });
      if (!Array.isArray(result?.texts)) throw new Error('translation_result_mismatch');
      return result.texts;
    }, report, signal);
  } catch (error) {
    requireTranslationNotAborted(signal);
    if (android) throw androidTranslationError(error);
    const code = typeof error === 'string' ? error.toLowerCase() : '';
    if (/^translation_unavailable$|unsupported|not supported|not available on this|not implemented/.test(code)) throw unsupported();
    if (/cancel/.test(code)) throw new OfflineTranslationError('翻訳モデルの準備をキャンセルしました。');
    if (/model|download|network|翻訳モデルを取得/.test(code)) throw downloadError();
    throw error;
  }
}
