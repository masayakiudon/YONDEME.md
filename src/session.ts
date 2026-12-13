import { createDraft, isDirty, type Draft } from './draft.ts';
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
};

export type Session = {
  tabs: TabSnapshot[];
  activeId: string;
  mode: 'source' | 'preview';
  edit: PreviewEdit | null;
};

export function snapshotTab(doc: { id: string; name: string; draft: Draft; target?: Target; newFile?: true }): TabSnapshot {
  return { id: doc.id, name: doc.name, raw: doc.draft.rawOnDisk,
    unsaved: isDirty(doc.draft) ? doc.draft.text : undefined, target: doc.target, newFile: doc.newFile };
}

// Previous builds persisted the original onboarding example as an ordinary tab.
const legacyWelcomeMarkdown = `# Yomu\n\nローカル文書を軽快に読むための **Markdown ビューア** です。\n\n## 主な記法\n\n- 箇条書きとチェックリスト\n- インラインコード: \`npm run dev\`\n- [Markdown](https://commonmark.org/) リンク\n\n| 機能 | 状態 |\n| --- | --- |\n| Source / Preview | 試作中 |\n| 表の横スクロール | 対応 |\n\n\u0060\u0060\u0060ts\nconst viewer = "local-first";\n\u0060\u0060\u0060\n`;

export function refreshWelcomeTab(tab: TabSnapshot, currentMarkdown: string): TabSnapshot {
  if (tab.id !== 'document-1' || tab.name !== 'Welcome.md' || tab.target ||
      tab.newFile || tab.unsaved !== undefined || tab.raw.replace(/\r\n/g, '\n') !== legacyWelcomeMarkdown) return tab;
  return { ...tab, raw: currentMarkdown };
}

export function restoreTab(tab: TabSnapshot) {
  const draft = createDraft(tab.raw);
  if (tab.unsaved !== undefined) draft.text = tab.unsaved;
  // Native write grants must be recovered from the OS, not from cached data.
  const target = tab.target?.kind === 'native' ? { ...tab.target, writable: false } : tab.target;
  return { id: tab.id, name: tab.name, draft, target, newFile: tab.newFile === true ? true as const : undefined };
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
