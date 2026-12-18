import { invoke, isTauri } from '@tauri-apps/api/core';

export class OfflineTranslationError extends Error {}

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type Pair = { sourceLanguage: string; targetLanguage: string };
type BrowserTranslator = {
  translate(text: string): Promise<string>;
  inputQuota?: number;
  measureInputUsage?(input: string): Promise<number>;
  destroy?(): void;
};
type BrowserTranslateAPI = {
  availability(pair: Pair): Promise<Availability>;
  create(pair: Pair & { monitor(target: EventTarget): void }): Promise<BrowserTranslator>;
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

async function translateBrowser(texts: string[], progress: (message: string) => void, api: BrowserTranslateAPI) {
  const state = await api.availability(pair);
  if (state === 'unavailable') throw unsupported();
  if (state !== 'available') progress('翻訳モデルを準備中…（初回はダウンロード）');
  let translator: BrowserTranslator;
  try {
    translator = await api.create({
      ...pair,
      monitor(target) {
        target.addEventListener('downloadprogress', (event) => {
          const { loaded, total } = event as ProgressEvent;
          const fraction = total > 0 ? loaded / total : loaded;
          const percent = Number.isFinite(fraction) ? Math.max(0, Math.min(100, Math.round(fraction * 100))) : 0;
          progress(`翻訳モデルをダウンロード中… ${percent}%`);
        });
      },
    });
  } catch { throw downloadError(); }
  try {
    const result: string[] = [];
    for (const text of texts) {
      progress(translating(result.length, texts.length));
      if (translator.inputQuota && translator.measureInputUsage && await translator.measureInputUsage(text) > translator.inputQuota) {
        throw new OfflineTranslationError('ブラウザで一度に翻訳できる段落の長さを超えています。');
      }
      result.push(await translator.translate(text));
    }
    return result;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new OfflineTranslationError('ブラウザで一度に翻訳できる段落の長さを超えています。');
    }
    throw error;
  } finally {
    translator.destroy?.();
  }
}

export async function translateOffline(texts: string[], progress: (message: string) => void): Promise<string[]> {
  if (texts.length > 1800 || texts.some((text) => text.length > 12000) ||
      texts.reduce((sum, text) => sum + text.length, 0) > 140000) {
    throw new OfflineTranslationError('この文書は端末内翻訳の上限を超えています。文書を分けてお試しください。');
  }
  if (!isTauri()) {
    const api = browserAPI();
    if (!api) throw unsupported();
    return translateBrowser(texts, progress, api);
  }

  // Standalone Edge and the WebView2 embedded in the Windows app are distinct.
  if (import.meta.env.MODE === 'windows') {
    const { getWindowsTranslationStatus, translateWindowsBlocks } = await import('./windows-translation');
    const status = await getWindowsTranslationStatus();
    if (status === 'unavailable') throw unsupported();
    progress(status === 'available' ? '英語から日本語に翻訳中…' : '翻訳モデルをダウンロード中…（約253 MB）');
    return translateWindowsBlocks(texts, undefined,
      (percent) => progress(`翻訳モデルをダウンロード中… ${percent}%`),
      (done, total) => progress(translating(done, total)))
      .catch((error: unknown) => {
        if (navigator.onLine === false || (error instanceof Error && error.message === 'translation_model_download')) throw downloadError();
        throw error;
      });
  }
  if (/Windows/i.test(navigator.userAgent)) throw unsupported();
  progress('翻訳モデルを準備中…（初回はダウンロード）');
  {
    try {
      const { status } = await invoke<{ status: Availability }>('translate_document_status');
      if (status === 'available') progress('英語から日本語に翻訳中…');
      else if (status === 'unavailable') throw unsupported();
    } catch (error) {
      if (error instanceof OfflineTranslationError) throw error;
    }
  }
  try {
    return (await invoke<{ texts: string[] }>('translate_document_blocks', { texts })).texts;
  } catch (error) {
    const code = typeof error === 'string' ? error.toLowerCase() : '';
    if (/^translation_unavailable$|unsupported|not supported|not available on this|not implemented/.test(code)) throw unsupported();
    if (/cancel/.test(code)) throw new OfflineTranslationError('翻訳モデルの準備をキャンセルしました。');
    if (/model|download|network|翻訳モデルを取得/.test(code)) throw downloadError();
    throw error;
  }
}
