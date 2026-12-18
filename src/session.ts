import { createDraft, isDirty, type Draft } from './draft.ts';
import type { FileMetadata } from './file-properties.ts';
import type { PreviewPosition } from './preview-scroll.ts';

export type Target = { kind: 'native'; path: string; writable: boolean } |
  { kind: 'browser'; handle: FileSystemFileHandle };

export type PreviewEdit = {
  id: string;
  kind: 'plain' | 'csv' | 'tsv';
  row: number;
  column: number;
  initial: string;
  value: string;
  position?: PreviewPosition;
};

type TabSnapshot = {
  id: string;
  name: string;
  raw: string;
  unsaved?: string;
  target?: Target;
  newFile?: true;
  fileSnapshot?: FileMetadata;
};

export type Session = {
  tabs: TabSnapshot[];
  activeId: string;
  mode: 'source' | 'preview';
  edit: PreviewEdit | null;
};

export function snapshotTab(doc: { id: string; name: string; draft: Draft; target?: Target; newFile?: true; fileSnapshot?: FileMetadata }): TabSnapshot {
  return { id: doc.id, name: doc.name, raw: doc.draft.rawOnDisk,
    unsaved: isDirty(doc.draft) ? doc.draft.text : undefined, target: doc.target, newFile: doc.newFile, fileSnapshot: doc.fileSnapshot };
}

// Previous builds persisted the original onboarding example as an ordinary tab.
const legacyWelcomeMarkdown = `# Yomu\n\nローカル文書を軽快に読むための **Markdown ビューア** です。\n\n## 主な記法\n\n- 箇条書きとチェックリスト\n- インラインコード: \`npm run dev\`\n- [Markdown](https://commonmark.org/) リンク\n\n| 機能 | 状態 |\n| --- | --- |\n| Source / Preview | 試作中 |\n| 表の横スクロール | 対応 |\n\n\u0060\u0060\u0060ts\nconst viewer = "local-first";\n\u0060\u0060\u0060\n`;

// Keep the previous bundled example exact so edited Welcome tabs are never replaced.
const welcome101Markdown = "# Yomuへようこそ\n\n**ファイルを開く**で端末上の文書を選ぶか、**新規作成**で空の下書きを作れます。\n\n| やりたいこと | 操作 |\n| --- | --- |\n| 文書を読む | **Preview** |\n| 原文を確認・編集する | **Source** |\n| 文書の中を探す | 虫眼鏡、または `Cmd/Ctrl + F` |\n| 表の幅や色を変える | 左ペインの歯車 |\n\n> [!NOTE]\n> 下書きは端末に残ります。元のファイルを書き換えるには、右上から明示的に**保存**してください。\n\n## Markdownを試す\n\n脚注番号にマウスを重ねるか、タップすると、その場で注を読めます。[^footnote]\n\n**Source** に切り替えると、注意枠や脚注、この Shell コードの書き方を確認できます。\n\n```bash\n# Shell と Python は標準で色分けされます\nprintf '%s\\n' 'Hello, Yomu!'\n```\n\n[数式・図などのサンプルを見る](https://github.com/masayakiudon/Yomu-MarkdownViewer/blob/main/docs/markdown-preview.md)\n\n[^footnote]: タッチ画面では、カードの外をタップすると閉じます。\n";

// Preserve the exact pre-rename sample; never replace user-authored content.
const preRenameWelcomeMarkdown = "# Yomuへようこそ\n\n**ファイルを開く**で端末上の文書を選ぶか、**新規作成**で空の下書きを作れます。\n\n| やりたいこと | 操作 |\n| --- | --- |\n| 文書を読む | **Preview** |\n| 原文を確認・編集する | **Source** |\n| 文書の中を探す | 虫眼鏡、または `Cmd/Ctrl + F` |\n| 表の幅や色を変える | 左ペインの歯車 |\n\n> [!NOTE]\n> 下書きは端末に残ります。元のファイルを書き換えるには、右上から明示的に**保存**してください。\n\n## Androidで相対画像を表示する\n\n画像の場所が `images/photo.png` のように文書からの相対パスで書かれている場合、**画像の読み取りを許可**を押します。Androidの画面でMarkdownが入っているフォルダを確認し、**このフォルダを使用**を選んでください。キャンセルしても本文は読めます。\n\n## Markdownを試す\n\n脚注番号にマウスを重ねるか、タップすると、その場で注を読めます。[^footnote]\n\n**Source** に切り替えると、注意枠や脚注、この Shell コードの書き方を確認できます。\n\n```bash\n# Shell と Python は標準で色分けされます\nprintf '%s\\n' 'Hello, Yomu!'\n```\n\n[数式・図などのサンプルを見る](https://github.com/masayakiudon/Yomu-MarkdownViewer/blob/main/docs/markdown-preview.md)\n\n[^footnote]: タッチ画面では、カードの外をタップすると閉じます。\n";

// Replace only the untouched Welcome copy shown before translation became opt-in.
const preExperimentalWelcome = "# YONDEME.mdへようこそ\n\n**ファイルを開く**で端末上の文書を選ぶか、**新規作成**で空の下書きを作れます。\n\n| やりたいこと | 操作 |\n| --- | --- |\n| 文書を読む | **Preview** |\n| 原文を確認・編集する | **Source** |\n| 英語の文書を日本語で読む | ツールバーの「A／文」 |\n| 文書の中を探す | 虫眼鏡、または `Cmd/Ctrl + F` |\n| 表の幅や色を変える | 左ペインの歯車 |\n\n> [!NOTE]\n> 下書きは端末に残ります。元のファイルを書き換えるには、右上から明示的に**保存**してください。\n\n## Androidで相対画像を表示する\n\n画像の場所が `images/photo.png` のように文書からの相対パスで書かれている場合、**画像の読み取りを許可**を押します。Androidの画面でMarkdownが入っているフォルダを確認し、**このフォルダを使用**を選んでください。キャンセルしても本文は読めます。\n\n## Markdownを試す\n\n脚注番号にマウスを重ねるか、タップすると、その場で注を読めます。[^footnote]\n\n**Source** に切り替えると、注意枠や脚注、この Shell コードの書き方を確認できます。\n\n```bash\n# Shell と Python は標準で色分けされます\nprintf '%s\\n' 'Hello, YONDEME.md!'\n```\n\n[数式・図などのサンプルを見る](https://github.com/masayakiudon/YONDEME.md/blob/main/docs/markdown-preview.md)\n\n[^footnote]: タッチ画面では、カードの外をタップすると閉じます。\n";

export function refreshWelcomeTab(tab: TabSnapshot, currentMarkdown: string): TabSnapshot {
  if (tab.id !== 'document-1' || tab.name !== 'Welcome.md' || tab.target ||
      tab.newFile || tab.unsaved !== undefined) return tab;
  const original = tab.raw.replace(/\r\n/g, '\n');
  if (original !== legacyWelcomeMarkdown && original !== welcome101Markdown && original !== preRenameWelcomeMarkdown && original !== preExperimentalWelcome) return tab;
  return { ...tab, raw: currentMarkdown };
}

export function restoreTab(tab: TabSnapshot) {
  const draft = createDraft(tab.raw);
  if (tab.unsaved !== undefined) draft.text = tab.unsaved;
  // Native write grants must be recovered from the OS, not from cached data.
  const target = tab.target?.kind === 'native' ? { ...tab.target, writable: false } : tab.target;
  return { id: tab.id, name: tab.name, draft, target, fileSnapshot: tab.fileSnapshot, newFile: tab.newFile === true ? true as const : undefined };
}

let connection: Promise<IDBDatabase> | undefined;
function db() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const req = indexedDB.open('yomu-local-session', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('sessions');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Draft storage cannot be opened'));
  });
  return connection;
}

export async function loadSession(): Promise<Session | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const req = database.transaction('sessions').objectStore('sessions').get('workspace');
    req.onsuccess = () => resolve(req.result as Session | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function writeSession(session: Session): Promise<void> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('sessions', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Draft storage write failed'));
    tx.objectStore('sessions').put(session, 'workspace');
  });
}
