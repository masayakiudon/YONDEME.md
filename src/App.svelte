<script lang="ts">
  import { onMount, tick } from 'svelte';
  import googleTranslationAttribution from './assets/google-translate-attribution.png';
  import { createTranslationPlan, applyTranslationPlan } from './document-translation';
  import { translateOffline, OfflineTranslationError } from './offline-translation';
  import { version as nativeVersion } from '../package.json';
  import welcomeMarkdown from './welcome.md?raw';
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { open, save } from '@tauri-apps/plugin-dialog';
  import { readFile, stat, writeTextFile } from '@tauri-apps/plugin-fs';
  import DOMPurify from 'dompurify';
  import { jumpToFootnote } from './markdown-markup';
  import { attachFootnotePreviews } from './footnote-preview';
  import { hydratePreviewMath } from './preview-math';
  import { hydratePreviewDiagrams } from './preview-diagrams';
  import { classifyPreviewLink, headingForFragment, nativeLinkPath } from './document-links';
  import { localImageParts, nativeImageBlob, imageFromFolder, verifyBrowserImageFolder } from './local-images';
  import { parseDelimited, parseDelimitedWithLines, replaceDelimitedCell } from './delimited';
  import { renderMarkdown, renderDelimitedTable, renderJsonPreview } from './preview';
  import { maxSyntaxBytes, parseSyntax, putSyntax, restoreSyntax, syntaxStorageKey, type SyntaxDefinition } from './syntax-definitions';
  import { readDocumentPosition, restoreDocumentPosition } from './document-position';
  import { syncSplitScroll } from './split-scroll';
  import { clearSearchHighlights, findPreview, findText, highlightMatches, showPreviewMatch, showSourceMatch, type PreviewMatch, type TextMatch } from './document-search';
  import { trackHeadingTrail, type HeadingTrail } from './heading-trail';
  import { scrollFileName } from './file-name-scroll';
  import { keepTableWidths } from './table-layout';
  import { holdPreviewPosition, readPreviewPosition } from './preview-scroll';
  import { pullRefresh, PULL_REFRESH_THRESHOLD } from './pull-refresh';
  import { countSource, declaredProperties, formatPropertyDate, type FileMetadata } from './file-properties';
  import { createDraft, encodeDraft, isDirty, markSaved, type Draft } from './draft';
  import { decodeNativeUtf8, decodeUtf8, readUtf8, webDocumentTypes, type FilePickerWindow } from './web-files';
  import { confirmDraftName, nextDraftName } from './document-name';
  import { loadSession, refreshWelcomeTab, restoreTab, snapshotTab, writeSession, type PreviewEdit, type Session, type Target } from './session';

  const appVersion = import.meta.env.MODE === 'pages' ? (import.meta.env.VITE_YONDEME_WEB_VERSION || nativeVersion) : nativeVersion;

  const documentExtensions = ['md', 'markdown', 'txt', 'json', 'csv', 'tsv'];
  const acceptedExtensions = documentExtensions.map((extension) => '.' + extension);

  function documentKind(name: string): 'markdown' | 'csv' | 'tsv' | 'plain' | 'json' | 'text' {
    if (/\.(md|markdown)$/i.test(name)) return 'markdown';
    if (/\.csv$/i.test(name)) return 'csv';
    if (/\.tsv$/i.test(name)) return 'tsv';
    if (/\.txt$/i.test(name)) return 'plain';
    if (/\.json$/i.test(name)) return 'json';
    return 'text';
  }

  function previewDocument(kind: ReturnType<typeof documentKind>, text: string, editable: boolean, definitions: SyntaxDefinition[]) {
    if (kind === 'markdown') return { html: renderMarkdown(text, definitions), message: '', error: false };
    if (kind === 'json') return { html: renderJsonPreview(text), message: '', error: false };
    const label = kind.toUpperCase();
    try {
      const { rows, lines } = parseDelimitedWithLines(text, kind === 'tsv' ? '\t' : ',');
      return rows.length
        ? { html: renderDelimitedTable(rows, editable, lines), message: '', error: false }
        : { html: '', message: label + ' にデータがありません。', error: false };
    } catch {
      return { html: '', message: label + ' を表にできませんでした。Source で原文を確認できます。', error: true };
    }
  }

  type Document = { id: string; name: string; draft: Draft; target?: Target; newFile?: true; fileSnapshot?: FileMetadata };
  type OpenedDocument = { name: string; raw: string; target?: Target; fileSnapshot?: FileMetadata };
  type Modal = { kind: 'discard' | 'download' | 'rename' | 'translate' | 'properties'; id: string };
  const previewFormats = [
    { id: 'plain', label: 'プレーンテキスト', available: true },
    { id: 'markdown', label: 'Markdown', available: false },
    { id: 'json', label: 'JSON', available: false },
    { id: 'table', label: 'CSV / TSV', available: true }
  ] as const;
  type PreviewFormat = typeof previewFormats[number]['id'];
  type Palette = {
    id: string;
    name: string;
    variables: Record<string, string>;
  };

  const palettes: Palette[] = [
    {
      id: 'red',
      name: '赤系（デフォルト）',
      variables: {
        '--page': '#faf8f7', '--surface': '#ffffff', '--sidebar': '#f5f2f0', '--text': '#262322',
        '--line': '#e5dedb', '--heading-rule': '#d8cdcc', '--muted': '#756d69',
        '--accent': '#a94b52', '--accent-strong': '#82393f', '--accent-soft': '#f4e8e5', '--accent-tint': '#e9e1de'
      }
    },
    {
      id: 'blue',
      name: '青系',
      variables: {
        '--page': '#f8fafc', '--surface': '#ffffff', '--sidebar': '#f1f5f9', '--text': '#222831',
        '--line': '#dce3eb', '--heading-rule': '#ccd7e4', '--muted': '#687587',
        '--accent': '#4778b5', '--accent-strong': '#315985', '--accent-soft': '#e5edf7', '--accent-tint': '#dce7f3'
      }
    },
    {
      id: 'green',
      name: '緑系',
      variables: {
        '--page': '#f8fbf8', '--surface': '#ffffff', '--sidebar': '#f0f5f1', '--text': '#252a26',
        '--line': '#dce5de', '--heading-rule': '#cddbd1', '--muted': '#6d786f',
        '--accent': '#4d8b66', '--accent-strong': '#37664d', '--accent-soft': '#e5f0e8', '--accent-tint': '#dce9df'
      }
    },
    {
      id: 'neutral',
      name: '無彩色',
      variables: {
        '--page': '#fafafa', '--surface': '#ffffff', '--sidebar': '#f3f4f4', '--text': '#292b2d',
        '--line': '#e1e3e4', '--heading-rule': '#d4d7d9', '--muted': '#74797c',
        '--accent': '#717a80', '--accent-strong': '#4f565b', '--accent-soft': '#eceeef', '--accent-tint': '#e1e4e6'
      }
    },
    {
      id: 'amber',
      name: '橙系',
      variables: {
        '--page': '#fcfaf7', '--surface': '#ffffff', '--sidebar': '#f7f2eb', '--text': '#2b2825',
        '--line': '#e8dfd5', '--heading-rule': '#dfd0bf', '--muted': '#7d7165',
        '--accent': '#bd6a2b', '--accent-strong': '#8c4c1b', '--accent-soft': '#f5e9dc', '--accent-tint': '#efe0cf'
      }
    }
  ];

  let documentIdSequence = 0;
  function createDocumentId() {
    return `document-${++documentIdSequence}`;
  }

  let documents: Document[] = [{ id: createDocumentId(), name: 'Welcome.md', draft: createDraft(welcomeMarkdown) }];
  let activeId = documents[0].id;
  let mode: 'preview' | 'source' = 'preview';
  let selectedPaletteId = 'red';
  let sourceWrap = false;
  let tableMode: 'fit' | 'scroll' = 'scroll';
  let headingTrailEnabled = false;
  let headingDepth = 2;
  let headingText: HeadingTrail | undefined;
  let headingOwner = '';
  const headingDepths = [1, 2, 3, 4, 5, 6];
  let fileMenu: { id: string; x: number; y: number; anchor: HTMLButtonElement } | null = null;
  let fileMenuScrimPressed = false;
  let properties: {
    name: string; location: string; locationLabel: string; format: string; bom: boolean;
    stats: ReturnType<typeof countSource>; declared: ReturnType<typeof declaredProperties>;
    unsaved: boolean; newFile: boolean; metadata: FileMetadata; loading: boolean;
  } | null = null;
  let settingsOpen = false;
  let sidebarOpen = false;
  let desktopSidebarHidden = false;
  let compareViews = false;
  let workspaceWidth = 0;
  let notice = '';
  let translationEnabled = false;
  let pullDistance = 0;
  let refreshingId: string | null = null;
  let reloadRequestId = '';
  let reloadInput: HTMLInputElement;
  type CachedTranslation = { id: string; source: string; text: string; replies: string[]; total: number };
  let translationController: AbortController | undefined;
  let translations = new Map<string, CachedTranslation>();
  let translatedDocumentId = '';
  let translatingId = '';
  let translationProgress = '';
  let translationError = '';
  let hoveredLink = '';
  let imageFolderRevision = 0;
  let imagePermissionOwner = '';
  let browserImageIssue = '';
  let androidImageFolderOwner = '';
  let androidImageFolderBusy = false;
  const linkOrigins = new Map<string, string>();
  const linkPositions = new Map<string, ReturnType<typeof readPreviewPosition>>();
  const browserLinkRoots = new Map<string, { root: FileSystemDirectoryHandle; parent: string[] }>();
  let savedDocumentId = '';
  let saveMenuOpen = false;
  let savingId: string | null = null;
  let modal: Modal | null = null;
  let downloadName = '';
  let renameValue = '';
  let renameError = '';
  let fileInput: HTMLInputElement;
  let syntaxInput: HTMLInputElement;
  let syntaxDefinitions: SyntaxDefinition[] = [];
  let syntaxNotice = '';
  let importingSyntax = false;
  let previewPermissions: Record<PreviewFormat, boolean> = { plain: false, markdown: false, json: false, table: false };
  let previewEdit: PreviewEdit | null = null;
  let previewError = '';
  let previewArticle: HTMLElement | undefined;
  let sourceArticle: HTMLTextAreaElement | undefined;
  const horizontalPositions = new Map<string, { source: number; preview: number[] }>();
  let modeSwitch = 0;
  let searchOpen = false;
  let searchQuery = '';
  let composingSearch = false;
  let searchInput: HTMLInputElement | undefined;
  let searchButton: HTMLButtonElement | undefined;
  let searchTimer: number | undefined;
  let searchGeneration = 0;
  let indexedQuery = '';
  let hitCount = 0;
  let currentHit = -1;
  let sourceHits: TextMatch[] = [];
  let previewHits: PreviewMatch[] = [];
  let stopPreviewScroll: (() => void) | undefined;
  let sessionReady = false;
  let sessionTimer: number | undefined;
  let storageFailed = false;
  const hasUnsaved = (doc: Document, pending?: PreviewEdit | null) =>
    doc.newFile === true || isDirty(doc.draft) || (pending?.id === doc.id && pending.value !== pending.initial);
  $: active = documents.find((doc) => doc.id === activeId) ?? documents[0];
  $: selectedPalette = palettes.find((palette) => palette.id === selectedPaletteId) ?? palettes[0];
  $: kind = active ? documentKind(active.name) : 'text';
  $: visibleMode = kind === 'text' ? 'source' : mode;
  // Below this width, keep the chosen single view rather than squeeze two panes.
  $: comparing = !!active && compareViews && workspaceWidth >= 720 && kind !== 'text';
  $: showSource = comparing || visibleMode === 'source';
  $: showPreview = comparing || visibleMode === 'preview';
  $: searchView = comparing ? 'preview' : visibleMode;
  $: cachedTranslation = active ? translations.get(active.id) : undefined;
  $: translated = translationEnabled && cachedTranslation && active?.id === translatedDocumentId &&
    active.draft.text === cachedTranslation.source ? cachedTranslation : undefined;
  $: preview = active && showPreview && kind !== 'plain'
    ? previewDocument(kind, translated?.text ?? active.draft.text, previewPermissions.table, syntaxDefinitions) : null;
  $: if (sessionReady) scheduleSession(documents, activeId, mode, previewEdit);
  $: rendered = preview?.html ? DOMPurify.sanitize(preview.html, { USE_PROFILES: { html: true } }) : '';
  $: showImageFolder = needsImageFolder(rendered, active?.id, imageFolderRevision);
  $: if (searchOpen && !composingSearch) queueSearch(searchQuery, active?.id, active?.draft.text, searchView, rendered);
  $: if (typeof document !== 'undefined' && selectedPalette) {
    for (const [variable, value] of Object.entries(selectedPalette.variables)) {
      document.documentElement.style.setProperty(variable, value);
    }
  }

  type LaunchQueueWindow = Window & {
    launchQueue?: { setConsumer(consumer: (params: { files: FileSystemFileHandle[] }) => void): void };
  };
  function sessionOf(tabs: Document[], id: string, currentMode: 'source' | 'preview', edit: PreviewEdit | null): Session {
    return { tabs: tabs.map(snapshotTab), activeId: id, mode: currentMode, edit };
  }

  function persistSession(session: Session) {
    window.clearTimeout(sessionTimer);
    void writeSession(session).then(() => { storageFailed = false; }).catch(() => { storageFailed = true; });
  }

  function scheduleSession(tabs: Document[], id: string, currentMode: 'source' | 'preview', edit: PreviewEdit | null) {
    window.clearTimeout(sessionTimer);
    sessionTimer = window.setTimeout(() => persistSession(sessionOf(tabs, id, currentMode, edit)), 120);
  }

  function flushSession() {
    if (sessionReady) persistSession(sessionOf(documents, activeId, mode, previewEdit));
  }

  async function restoreWorkspace() {
    try {
      const saved = await loadSession();
      if (!saved) return;
      let restored: Document[] = saved.tabs.map((tab) => restoreTab(refreshWelcomeTab(tab, welcomeMarkdown)));
      if (androidTauri()) {
        restored = await Promise.all(restored.map(async (doc) => {
          if (doc.target?.kind !== 'native' || !doc.target.path.startsWith('content://')) return doc;
          const info = await describeNativeFile(doc.target.path);
          return { ...doc, target: { ...doc.target, writable: info.writable } };
        }));
      }
      documents = restored;
      documentIdSequence = restored.reduce((max, doc) => Math.max(max, Number(doc.id.split('-').at(-1)) || 0), 0);
      activeId = restored.some((doc) => doc.id === saved.activeId) ? saved.activeId : restored[0]?.id ?? '';
      mode = saved.mode === 'source' ? 'source' : 'preview';
      previewEdit = saved.edit && restored.some((doc) => doc.id === saved.edit?.id) ? saved.edit : null;
    } catch {
      storageFailed = true;
    }
  }

  onMount(() => {
    try { syntaxDefinitions = restoreSyntax(localStorage.getItem(syntaxStorageKey)); }
    catch { syntaxNotice = '保存した言語定義を読み込めませんでした。'; }
    try {
      const storedPalette = localStorage.getItem('yomu-color-palette');
      if (storedPalette && palettes.some((palette) => palette.id === storedPalette)) selectedPaletteId = storedPalette;
      sourceWrap = localStorage.getItem('yomu-source-wrap') === 'true';
      translationEnabled = localStorage.getItem('yomu-experimental-translation') === 'true';
      desktopSidebarHidden = localStorage.getItem('yomu-desktop-sidebar-hidden') === 'true';
      compareViews = localStorage.getItem('yomu-compare-views') === 'true';
      const storedTableMode = localStorage.getItem('yomu-table-mode');
      if (storedTableMode === 'fit' || storedTableMode === 'scroll') tableMode = storedTableMode;
      const heading = JSON.parse(localStorage.getItem('yomu-heading-trail') ?? '{}');
      headingTrailEnabled = heading?.enabled === true;
      if (headingDepths.includes(heading?.depth)) headingDepth = heading.depth;
      const settings = JSON.parse(localStorage.getItem('yomu-preview-edit-permissions') ?? '{}');
      for (const item of previewFormats) previewPermissions[item.id] = settings?.[item.id] === true;
      previewPermissions = { ...previewPermissions };
    } catch {
      // Keep defaults when storage is unavailable.
    }

    let mounted = true;
    let unlisten = () => {};
    let restored = restoreWorkspace().then(() => { if (mounted) sessionReady = true; });
    const onHidden = () => { if (document.visibilityState === 'hidden') flushSession(); };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', flushSession);

    if (isTauri()) {
      // Drain the native queue after the listener is ready, including launch
      // events that arrived before the webview mounted. An event is only a signal.
      let pendingOpen = restored;
      function drainNativeFiles() {
        pendingOpen = pendingOpen.then(async () => {
          if (!mounted) return;
          const files = await invoke<string[]>('opened_files');
          if (mounted && files.length) await openNativeFiles(files);
        }).catch(() => { if (mounted) notice = '共有されたファイルを取得できませんでした。'; });
      }
      void listen('files-opened', drainNativeFiles).then((stop) => {
        if (!mounted) { stop(); return; }
        unlisten = stop;
        drainNativeFiles();
      }).catch(() => drainNativeFiles());
    } else {
      (window as LaunchQueueWindow).launchQueue?.setConsumer(({ files }) => {
        void restored.then(() => { if (mounted) return openBrowserHandles(files); });
      });
    }
    return () => {
      mounted = false;
      unlisten();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', flushSession);
    };
  });

  function androidTauri() {
    return isTauri() && /Android/i.test(navigator.userAgent);
  }

  function wasCancelled(error: unknown) {
    return (error instanceof DOMException && error.name === 'AbortError') ||
      /file picker cancel(l)?ed/i.test(String(error));
  }

  async function loadDocuments(opening: Promise<OpenedDocument>[]) {
    const results = await Promise.allSettled(opening);
    const opened = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
    if (opened.length) await addDocuments(opened);
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed) notice = opened.length
      ? '一部のファイルを開けませんでした。UTF-8 の文書か、読み取り権限を確認してください。'
      : 'ファイルを開けませんでした。UTF-8 の文書か、読み取り権限を確認してください。';
  }

  async function openNativeFiles(paths: string[]) {
    await loadDocuments(paths.map((path) => readNativeDocument(path)));
  }

  function applySyntaxFile(raw: string) {
    const definition = parseSyntax(raw);
    const replacing = syntaxDefinitions.some((entry) => entry.language === definition.language);
    const next = putSyntax(syntaxDefinitions, definition);
    localStorage.setItem(syntaxStorageKey, JSON.stringify(next));
    syntaxDefinitions = next;
    syntaxNotice = definition.language + (replacing ? ' の定義を更新しました。' : ' を追加しました。');
  }

  function removeSyntax(language: string) {
    try {
      const next = syntaxDefinitions.filter((entry) => entry.language !== language);
      localStorage.setItem(syntaxStorageKey, JSON.stringify(next));
      syntaxDefinitions = next;
      syntaxNotice = language + ' を削除しました。';
    } catch (error) {
      syntaxNotice = error instanceof Error ? error.message : '設定を保存できませんでした。';
    }
  }

  async function importBrowserSyntax(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > maxSyntaxBytes) throw Error('定義ファイルは64 KB以下にしてください。');
      applySyntaxFile(await readUtf8(file));
    } catch (error) {
      syntaxNotice = error instanceof Error ? error.message : '定義ファイルを読み込めませんでした。';
    }
  }

  async function importSyntax() {
    if (!isTauri()) { syntaxInput.click(); return; }
    if (importingSyntax) return;
    importingSyntax = true;
    try {
      const selected = androidTauri()
        ? (await invoke<{ files: string[] }>('android_open_documents', { syntaxOnly: true })).files[0]
        : await open({ multiple: false, directory: false, filters: [{ name: 'YONDEME.md Syntax JSON', extensions: ['json'] }] });
      if (!selected || Array.isArray(selected)) return;
      if (androidTauri()) {
        const { bytes } = await invoke<{ bytes: number[] }>('android_read_syntax', { uri: selected });
        applySyntaxFile(decodeUtf8(Uint8Array.from(bytes)));
      } else {
        applySyntaxFile(decodeUtf8(await readFile(selected)));
      }
    } catch (error) {
      if (!wasCancelled(error)) syntaxNotice = error instanceof Error ? error.message : String(error || '定義ファイルを読み込めませんでした。');
    } finally {
      importingSyntax = false;
    }
  }

  async function openFiles(input?: FileList | null) {
    if (input == null) return;
    const files = Array.from(input);
    fileInput.value = '';
    await loadDocuments(files.map(async (file) => ({ name: file.name, raw: await readUtf8(file), fileSnapshot: browserMetadata(file) })));
  }

  async function openBrowserHandles(handles: FileSystemFileHandle[]) {
    await loadDocuments(handles.map(async (handle) => ({
      name: handle.name,
      raw: await readUtf8(await handle.getFile()),
      target: { kind: 'browser', handle }
    })));
  }

  async function chooseFiles() {
    sidebarOpen = false;
    if (!isTauri()) {
      const picker = window as FilePickerWindow;
      if (picker.showOpenFilePicker) {
        try {
          await openBrowserHandles(await picker.showOpenFilePicker({ multiple: true, types: webDocumentTypes }));
          return;
        } catch (error) {
          if (wasCancelled(error)) return;
          // Fall back to the upload picker if the browser blocks handle access.
        }
      }
      fileInput.click();
      return;
    }
    try {
      const selected = androidTauri()
        ? (await invoke<{ files: string[] }>('android_open_documents')).files
        : await open({
            multiple: true,
            directory: false,
            filters: [{ name: 'Documents', extensions: documentExtensions }]
          });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      await loadDocuments(paths.map((path) => readNativeDocument(path, true)));
    } catch (error) {
      if (!wasCancelled(error)) notice = 'ファイルを開けませんでした。';
    }
  }

  async function describeNativeFile(path: string, remember = false) {
    let candidate = path.split(/[\\/]/).pop() ?? '';
    const content = path.startsWith('content://');
    if (/^(file|content):\/\//i.test(path)) {
      try {
        candidate = decodeURIComponent(new URL(path).pathname.split('/').pop() ?? '') || candidate;
      } catch {
        // Leave the last segment intact if the provider sent an invalid URL.
      }
    }
    if (content && androidTauri()) {
      try {
        const info = await invoke<{ name: string; writable: boolean }>('android_document_info', { uri: path, remember });
        if (info?.name) return { name: info.name, writable: info.writable };
        if (acceptedExtensions.some((ext) => candidate.toLowerCase().endsWith(ext))) {
          return { name: candidate, writable: !!info?.writable };
        }
        return { name: 'Markdown.md', writable: !!info?.writable };
      } catch {
        // Still allow reading a granted URI if the metadata query fails.
        return { name: /\.[a-z0-9]{1,8}$/i.test(candidate) ? candidate : 'Markdown.md', writable: false };
      }
    }
    return { name: candidate || 'Document', writable: !content };
  }

  async function readNativeDocument(path: string, remember = false): Promise<OpenedDocument> {
    const info = await describeNativeFile(path, remember);
    return { name: info.name, raw: decodeUtf8(await readFile(path)), target: { kind: 'native', path, writable: info.writable } };
  }

  function nativeIdentity(path: string) {
    if (!path.startsWith('file://')) return path;
    try { return decodeURIComponent(new URL(path).pathname); } catch { return path; }
  }

  async function sameTarget(a?: Target, b?: Target): Promise<boolean> {
    if (a?.kind === 'native' && b?.kind === 'native') return nativeIdentity(a.path) === nativeIdentity(b.path);
    if (a?.kind === 'browser' && b?.kind === 'browser') return a.handle.isSameEntry(b.handle);
    return false;
  }

  async function addDocuments(files: OpenedDocument[]) {
    let opened = 0;
    notice = '';
    for (const file of files) {
      if (!acceptedExtensions.some((extension) => file.name.toLowerCase().endsWith(extension))) continue;
      let existing: Document | undefined;
      for (const doc of documents) {
        if (await sameTarget(doc.target, file.target)) { existing = doc; break; }
      }
      if (existing) {
        // Refresh clean tabs, but never discard edits or replace a baseline during a write.
        if (!hasUnsaved(existing, previewEdit) && savingId !== existing.id) {
          const target = existing.target?.kind === 'native' && existing.target.writable ? existing.target : file.target;
          documents = documents.map((doc) => doc.id === existing?.id
            ? { ...doc, name: file.name, draft: createDraft(file.raw), target, fileSnapshot: file.fileSnapshot }
            : doc);
        } else if (existing.target?.kind === 'native' && !existing.target.writable &&
          file.target?.kind === 'native' && file.target.writable) {
          const target = file.target;
          documents = documents.map((doc) => doc.id === existing?.id ? { ...doc, target } : doc);
        }
        activeId = existing.id;
        mode = previewEdit?.id === existing.id ? 'preview' : (hasUnsaved(existing) || documentKind(existing.name) === 'plain' ? 'source' : 'preview');
      } else {
        const doc = { id: createDocumentId(), name: file.name, draft: createDraft(file.raw), target: file.target, fileSnapshot: file.fileSnapshot };
        documents = [...documents, doc];
        activeId = doc.id;
        mode = documentKind(doc.name) === 'plain' ? 'source' : 'preview';
      }
      opened++;
    }
    if (!opened && files.length) notice = '対応しているのは ' + acceptedExtensions.join('、') + ' です';
  }

  function createDocument() {
    if (!sessionReady) return;
    const doc = { id: createDocumentId(), name: nextDraftName(documents.map((tab) => tab.name)),
      draft: createDraft(''), newFile: true as const };
    documents = [...documents, doc];
    activeId = doc.id;
    mode = 'source';
    saveMenuOpen = false;
    settingsOpen = false;
    sidebarOpen = false;
    notice = '';
    flushSession();
  }

  function beginRename() {
    if (!active?.newFile || savingId === active.id) return;
    if (previewEdit?.id === active.id && previewEdit.value !== previewEdit.initial) {
      notice = 'プレビューの編集中の箇所を確定してから、ファイル名を変更してください。';
      return;
    }
    renameValue = active.name;
    renameError = '';
    modal = { kind: 'rename', id: active.id };
  }

  function finishRename(id: string) {
    const doc = documents.find((tab) => tab.id === id);
    if (!doc?.newFile) return;
    const name = confirmDraftName(renameValue, doc.name);
    if (!name) {
      renameError = 'ファイル名を確認してください。区切り記号などは使えません。';
      return;
    }
    if (previewEdit?.id === id) previewEdit = null;
    if (documentKind(doc.name) !== documentKind(name)) horizontalPositions.delete(id);
    documents = documents.map((tab) => tab.id === id ? { ...tab, name } : tab);
    modal = null;
    notice = '';
    flushSession();
  }

  function editSource(id: string, text: string) {
    if (translatingId === id && documents.find((doc) => doc.id === id)?.draft.text !== text) stopTranslation(id);
    if (savedDocumentId === id) savedDocumentId = '';
    documents = documents.map((doc) => doc.id === id && doc.draft.text !== text
      ? { ...doc, draft: { ...doc.draft, text } }
      : doc);
  }

  async function readTarget(target: Target) {
    return target.kind === 'native' ? decodeUtf8(await readFile(target.path)) : readUtf8(await target.handle.getFile());
  }

  function setTranslationEnabled(enabled: boolean) {
    translationEnabled = enabled;
    if (!enabled) {
      if (translatingId) stopTranslation(translatingId);
      translatedDocumentId = '';
      translations = new Map();
      translationError = '';
      if (modal?.kind === 'translate') modal = null;
    }
    try { localStorage.setItem('yomu-experimental-translation', String(enabled)); }
    catch { notice = '翻訳の設定を端末に保持できませんでした。'; }
  }

  function readyToReload(doc: Document) {
    if (doc.newFile) {
      notice = '新規文書は保存してから更新できます。';
      return false;
    }
    if (hasUnsaved(doc, previewEdit) || previewEdit?.id === doc.id || savingId === doc.id) {
      notice = '編集中の文書は更新しません。変更を保存してからお試しください。';
      return false;
    }
    return !refreshingId;
  }

  function requestDocumentReload() {
    const snapshot = active;
    if (!snapshot || !readyToReload(snapshot)) return;
    reloadRequestId = '';
    if (!snapshot.target) {
      if (!isTauri() && !(snapshot.name === 'Welcome.md' && snapshot.draft.rawOnDisk === welcomeMarkdown)) {
        // A standard browser picker returns a File snapshot, not a persistent
        // handle. Only an explicit reselection can expose an external edit.
        reloadRequestId = snapshot.id;
        notice = 'このブラウザーで更新するには、元のファイルを選び直してください。';
      } else {
        notice = '読み直せる元ファイルがありません。';
      }
      return;
    }
    const target = snapshot.target;
    void reloadCleanDocument(snapshot, () => readTarget(target));
  }

  function reloadFromPicker(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    const snapshot = active;
    if (!file || !snapshot || snapshot.id !== reloadRequestId || !readyToReload(snapshot)) return;
    if (file.name !== snapshot.name) {
      notice = '元のファイルと同じ名前のファイルを選んでください。';
      return;
    }
    reloadRequestId = '';
    void reloadCleanDocument(snapshot, () => readUtf8(file), browserMetadata(file));
  }

  async function reloadCleanDocument(snapshot: Document, read: () => Promise<string>, fileSnapshot?: FileMetadata) {
    const id = snapshot.id;
    refreshingId = id;
    notice = '';
    try {
      const raw = await read();
      const current = documents.find((doc) => doc.id === id);
      // Re-check after I/O. Edits, a save, relinking or closing the tab while
      // the picker or file provider is busy must not overwrite a newer draft.
      if (current !== snapshot || hasUnsaved(snapshot, previewEdit) ||
          previewEdit?.id === id || savingId === id) {
        if (current && active?.id === id) notice = '編集中の内容を残すため、更新を取り消しました。';
        return;
      }
      const changed = raw !== snapshot.draft.rawOnDisk;
      if (changed) {
        stopTranslation(id);
        if (translatedDocumentId === id) translatedDocumentId = '';
        if (translations.has(id)) {
          const remaining = new Map(translations);
          remaining.delete(id);
          translations = remaining;
        }
        hoveredLink = '';
        if (savedDocumentId === id) savedDocumentId = '';
        documents = documents.map((doc) => doc.id === id ? { ...doc, draft: createDraft(raw), fileSnapshot } : doc);
      } else if (fileSnapshot) {
        documents = documents.map((doc) => doc.id === id ? { ...doc, fileSnapshot } : doc);
      }
      if (changed || fileSnapshot) flushSession();
      // Relative images are re-read even if the Markdown itself is unchanged.
      imageFolderRevision++;
      if (active?.id === id) notice = changed ? '文書を更新しました。' : '文書はすでに最新です。';
    } catch {
      if (active?.id === id) notice = '元のファイルを読み直せませんでした。場所や読み取り権限を確認し、開き直してください。';
    } finally {
      if (refreshingId === id) refreshingId = null;
    }
  }

  async function writeTarget(target: Target, raw: string) {
    if (target.kind === 'native') {
      await writeTextFile(target.path, raw);
    } else {
      const stream = await target.handle.createWritable();
      try {
        await stream.write(raw);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
    }
  }

  async function saveDocument(asCopy: boolean) {
    savedDocumentId = '';
    saveMenuOpen = false;
    if (!active || savingId) return;
    const snapshot = active;
    if (previewEdit?.id === snapshot.id && previewEdit.value !== previewEdit.initial) {
      notice = 'プレビューで編集中の箇所を ✓ で確定してから保存してください。';
      mode = 'preview';
      return;
    }
    asCopy ||= snapshot.newFile === true;
    const picker = window as FilePickerWindow;
    if (asCopy && !isTauri() && !picker.showSaveFilePicker) {
      downloadName = snapshot.name;
      modal = { kind: 'download', id: snapshot.id };
      return;
    }

    if (!asCopy && (!snapshot.target || (snapshot.target.kind === 'native' && !snapshot.target.writable))) {
      notice = '元ファイルへの書き込み権限がありません。同じファイルを開き直すか、「名前をつけて保存」を選んでください。';
      return;
    }
    if (!asCopy && !hasUnsaved(snapshot)) {
      notice = '保存する変更はありません。';
      return;
    }

    savingId = snapshot.id;
    notice = '';
    try {
      let target = snapshot.target;
      let name = snapshot.name;
      if (asCopy) {
        if (isTauri()) {
          const extension = name.split('.').pop()?.toLowerCase() ?? 'txt';
          const path = await save({ title: '名前をつけて保存', defaultPath: name,
            filters: snapshot.newFile ? undefined : [{ name: 'Document', extensions: [extension] }] });
          if (!path) return;
          const info = await describeNativeFile(path, true);
          name = info.name;
          target = { kind: 'native', path, writable: info.writable };
        } else {
          const handle = await picker.showSaveFilePicker!({ suggestedName: name, types: webDocumentTypes });
          name = handle.name;
          target = { kind: 'browser', handle };
        }
      }
      if (!target) return;
      if (target.kind === 'browser' && !asCopy) {
        const handle = target.handle as FileSystemFileHandle & {
          requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
        };
        if (handle.requestPermission && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
          notice = '書き込みが許可されませんでした。「名前をつけて保存」でコピーを保存できます。';
          return;
        }
      }
      for (const doc of documents) {
        if (doc.id !== snapshot.id && await sameTarget(doc.target, target)) {
          notice = '保存先は別のタブで開いています。別の名前を選んでください。';
          return;
        }
      }
      if ((!asCopy || await sameTarget(snapshot.target, target)) &&
           await readTarget(target) !== snapshot.draft.rawOnDisk) {
        notice = '元ファイルが別のアプリで変更されています。上書きせず、「名前をつけて保存」でコピーを作れます。';
        return;
      }
      const encoded = encodeDraft(snapshot.draft);
      await writeTarget(target, encoded);
      documents = documents.map((doc) => doc.id === snapshot.id
        ? { ...doc, name, target, newFile: undefined, draft: markSaved(doc.draft, snapshot.draft, encoded) }
        : doc);
      savedDocumentId = snapshot.id;
    } catch (error) {
      if (!wasCancelled(error)) {
        notice = asCopy
          ? '保存できませんでした。保存先の権限や空き容量を確認してください。'
          : '上書き保存できませんでした。「名前をつけて保存」でコピーを作れます。';
      }
    } finally {
      savingId = null;
    }
  }

  function downloadCopy(id: string) {
    const doc = documents.find((entry) => entry.id === id);
    if (!doc) return;
    const chosen = downloadName.trim().replace(/[\\/]/g, '_');
    if (!chosen) return;
    const extension = doc.name.split('.').pop() ?? 'txt';
    const name = /\.[a-z0-9]+$/i.test(chosen) ? chosen : chosen + '.' + extension;
    const url = URL.createObjectURL(new Blob([encodeDraft(doc.draft)], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    modal = null;
    if (doc.newFile) {
      documents = documents.map((tab) => tab.id === id ? { ...tab, name } : tab);
      flushSession();
      notice = name + ' のダウンロードを開始しました。';
    } else {
      notice = 'コピーのダウンロードを開始しました。元ファイルは変更していません。';
    }
  }

  function browserMetadata(file: File): FileMetadata {
    return { size: file.size, modified: file.lastModified };
  }

  async function fileMetadata(target: Target): Promise<FileMetadata> {
    if (target.kind === 'browser') return browserMetadata(await target.handle.getFile());
    if (target.path.startsWith('content://')) {
      if (!androidTauri()) return {};
      const info = await invoke<FileMetadata>('android_document_info', { uri: target.path, includeMetadata: true });
      return { size: info?.size, modified: info?.modified };
    }
    // Use Tauri's existing file scope; don't add any directory or path grants.
    const info = await stat(target.path.startsWith('file://') ? new URL(target.path) : target.path);
    return { size: info.size, created: info.birthtime?.getTime(), modified: info.mtime?.getTime() };
  }

  async function showProperties(id: string) {
    const doc = documents.find((tab) => tab.id === id);
    if (!doc) return;
    dismissFileMenu(true);
    saveMenuOpen = false;
    const target = doc.target;
    const isNative = target?.kind === 'native';
    const content = isNative && target.path.startsWith('content://');
    const kind = documentKind(doc.name);
    const request = {
      name: doc.name,
      location: doc.newFile ? '未保存（保存先なし）' : isNative ? nativeIdentity(target.path) : '取得できません',
      locationLabel: content ? 'ファイルの場所（URI）' : 'ファイルパス',
      format: ({ markdown: 'Markdown', csv: 'CSV', tsv: 'TSV', json: 'JSON', plain: 'プレーンテキスト', text: 'テキスト' })[kind],
      bom: doc.draft.bom,
      stats: countSource(doc.draft.text),
      declared: kind === 'markdown' ? declaredProperties(doc.draft.text) : {},
      unsaved: hasUnsaved(doc, previewEdit),
      newFile: doc.newFile === true,
      metadata: doc.fileSnapshot ?? {},
      loading: !!target
    };
    properties = request;
    modal = { kind: 'properties', id };
    if (!target) return;
    let metadata: FileMetadata = request.metadata;
    try { metadata = await fileMetadata(target); } catch { /* Keep available fields and show the rest as unavailable. */ }
    if (properties === request && modal?.kind === 'properties' && modal.id === id) {
      properties = { ...request, metadata, loading: false };
    }
  }

  async function openFileMenu(id: string, anchor: HTMLButtonElement, x: number, y: number, focus: boolean) {
    fileMenuScrimPressed = false;
    fileMenu = { id, anchor, x: Math.max(8, Math.min(x, innerWidth - 168)), y: Math.max(8, Math.min(y, innerHeight - 64)) };
    const request = fileMenu;
    if (focus) {
      await tick();
      if (request === fileMenu) document.querySelector<HTMLButtonElement>('.file-context-menu button')?.focus();
    }
  }

  function dismissFileMenu(refocus = false) {
    const old = fileMenu;
    fileMenu = null;
    if (refocus) old?.anchor.focus({ preventScroll: true });
  }

  function fileTabMenu(node: HTMLButtonElement, id: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pointer: { id: number; x: number; y: number } | undefined;
    let suppressClick = false;
    const cancel = () => { clearTimeout(timer); pointer = undefined; };
    const down = (event: PointerEvent) => {
      cancel();
      suppressClick = false;
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen' || !event.isPrimary || event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      const start = pointer;
      timer = setTimeout(() => {
        if (pointer !== start) return;
        suppressClick = true;
        void openFileMenu(id, node, start.x, start.y + 12, false);
      }, 525);
    };
    const move = (event: PointerEvent) => {
      if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 9) cancel();
    };
    const context = (event: MouseEvent) => {
      event.preventDefault();
      if (suppressClick && fileMenu?.id === id) return;
      const touch = !!pointer || (event as PointerEvent).pointerType === 'touch';
      cancel();
      suppressClick = true;
      const bounds = node.getBoundingClientRect();
      void openFileMenu(id, node, event.clientX || bounds.left, event.clientY || bounds.bottom, !touch);
    };
    const click = (event: MouseEvent) => {
      if (suppressClick && event.detail !== 0) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      suppressClick = false;
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
      event.preventDefault();
      const bounds = node.getBoundingClientRect();
      void openFileMenu(id, node, bounds.left, bounds.bottom, true);
    };
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    node.addEventListener('pointerdown', down, options);
    node.addEventListener('pointermove', move, options);
    node.addEventListener('pointerup', cancel, options);
    node.addEventListener('pointercancel', cancel, options);
    node.addEventListener('contextmenu', context, options);
    node.addEventListener('click', click, { ...options, capture: true });
    node.addEventListener('keydown', key, options);
    return { destroy() { cancel(); listeners.abort(); } };
  }

  function showModal(dialog: HTMLDialogElement) {
    dialog.showModal();
    return { destroy: () => dialog.close() };
  }

  function leavePage(event: BeforeUnloadEvent) {
    flushSession();
    if (!storageFailed && !savingId) return;
    if (!documents.some((doc) => hasUnsaved(doc, previewEdit)) && !savingId) return;
    event.preventDefault();
    event.returnValue = true;
  }

  function keyboard(event: KeyboardEvent) {
    if (event.key === 'Escape' && fileMenu) {
      event.preventDefault();
      dismissFileMenu(true);
      return;
    }
    if (modal?.kind === 'properties') return;
    searchShortcut(event);
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && saveMenuOpen) saveMenuOpen = false;
    if (!modal && active && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void saveDocument(event.shiftKey);
    }
  }

  function toggleDesktopSidebar() {
    desktopSidebarHidden = !desktopSidebarHidden;
    settingsOpen = false;
    try { localStorage.setItem('yomu-desktop-sidebar-hidden', String(desktopSidebarHidden)); }
    catch { /* Keep the choice for this session. */ }
  }

  function setCompareViews(enabled: boolean) {
    compareViews = enabled;
    settingsOpen = false;
    try { localStorage.setItem('yomu-compare-views', String(enabled)); }
    catch { /* Keep the choice for this session. */ }
  }

  function currentView() {
    return visibleMode === 'source' ? sourceArticle : previewArticle;
  }

  async function switchMode(next: 'source' | 'preview') {
    if (!active || comparing || next === visibleMode || (next === 'preview' && kind === 'text')) return;
    const id = active.id;
    const oldView = currentView();
    const anchor = oldView && readDocumentPosition(oldView);
    const offsets = horizontalPositions.get(id) ?? { source: 0, preview: [] };
    if (sourceArticle && visibleMode === 'source' && !sourceWrap) offsets.source = sourceArticle.scrollLeft;
    if (previewArticle && visibleMode === 'preview') {
      offsets.preview = Array.from(previewArticle.querySelectorAll('.table-scroll'), (table) => table.scrollLeft);
    }
    horizontalPositions.set(id, offsets);
    stopPreviewScroll?.();
    const generation = ++modeSwitch;
    mode = next;
    await tick();
    if (active?.id !== id || generation !== modeSwitch || visibleMode !== next) return;
    const view = currentView();
    if (!view || !anchor) return;
    restoreDocumentPosition(view, anchor);
    if (next === 'source') { if (!sourceWrap) view.scrollLeft = offsets.source; }
    else {
      // Width caps are also applied in an animation frame.
      requestAnimationFrame(() => {
        if (currentView() !== view || generation !== modeSwitch) return;
        restoreDocumentPosition(view, anchor);
        view.querySelectorAll('.table-scroll').forEach((table, i) => { table.scrollLeft = offsets.preview[i] ?? 0; });
      });
    }
  }

  async function openSearch() {
    if (!active) return;
    searchOpen = true;
    await tick();
    searchInput?.focus({ preventScroll: true });
    searchInput?.select();
  }

  function closeSearch() {
    searchOpen = false;
    composingSearch = false;
    searchQuery = '';
    indexedQuery = '';
    hitCount = 0;
    currentHit = -1;
    sourceHits = [];
    previewHits = [];
    window.clearTimeout(searchTimer);
    ++searchGeneration;
    clearSearchHighlights();
    searchButton?.focus({ preventScroll: true });
  }

  function queueSearch(query: string, id: string | undefined, _text: string | undefined,
    display: 'source' | 'preview', _html: string) {
    window.clearTimeout(searchTimer);
    const generation = ++searchGeneration;
    searchTimer = window.setTimeout(async () => {
      await tick();
      if (!searchOpen || generation !== searchGeneration || active?.id !== id || searchView !== display) return;
      const jump = query !== indexedQuery;
      indexedQuery = query;
      sourceHits = display === 'source' && sourceArticle ? findText(sourceArticle.value, query) : [];
      previewHits = display === 'preview' && previewArticle ? findPreview(previewArticle, query) : [];
      hitCount = sourceHits.length + previewHits.length;
      currentHit = hitCount ? (jump ? 0 : Math.max(0, Math.min(hitCount - 1, currentHit))) : -1;
      if (display === 'preview') highlightMatches(previewHits, currentHit, true);
      else clearSearchHighlights();
      if (jump && hitCount) showHit(0);
    }, query ? 100 : 0);
  }

  function showHit(index: number) {
    if (!hitCount) return;
    currentHit = (index + hitCount) % hitCount;
    stopPreviewScroll?.();
    if (searchView === 'source' && sourceArticle && sourceHits[currentHit]) {
      showSourceMatch(sourceArticle, sourceHits[currentHit]);
    } else if (searchView === 'preview' && previewArticle && previewHits[currentHit]) {
      highlightMatches(previewHits, currentHit, false);
      showPreviewMatch(previewArticle, previewHits[currentHit]);
    }
  }

  function searchShortcut(event: KeyboardEvent) {
    if (event.key === 'Escape' && searchOpen && !event.defaultPrevented &&
        !modal && !(previewEdit?.id === active?.id && showPreview)) {
      event.preventDefault();
      closeSearch();
    } else if ((event.metaKey || event.ctrlKey) && !event.altKey &&
        event.key.toLowerCase() === 'f' && active && !modal && !(previewEdit?.id === active.id && showPreview)) {
      event.preventDefault();
      void openSearch();
    }
  }

  function translationButton() {
    if (!translationEnabled || !active || (kind !== 'markdown' && kind !== 'plain') || previewEdit?.id === active.id) return;
    translationError = '';
    if (showPreview && translated) {
      void showTranslatedPreview(active.id, false);
    } else if (cachedTranslation?.source === active.draft.text) {
      void showTranslatedPreview(active.id, true);
    } else if (!translatingId) {
      modal = { kind: 'translate', id: active.id };
    }
  }

  async function showTranslatedPreview(id: string, enabled: boolean) {
    if (active?.id !== id) return;
    const oldView = comparing ? previewArticle : currentView();
    const anchor = oldView && readDocumentPosition(oldView);
    const offsets = Array.from(previewArticle?.querySelectorAll('.table-scroll') ?? [], (table) => table.scrollLeft);
    stopPreviewScroll?.();
    const generation = ++modeSwitch;
    hoveredLink = '';
    translatedDocumentId = enabled ? id : '';
    mode = 'preview';
    await tick();
    const view = previewArticle;
    if (!anchor || !view || active?.id !== id || generation !== modeSwitch) return;
    const restore = () => {
      if (active?.id !== id || previewArticle !== view || generation !== modeSwitch) return;
      restoreDocumentPosition(view, anchor);
      view.querySelectorAll('.table-scroll').forEach((table, i) => { table.scrollLeft = offsets[i] ?? 0; });
    };
    restore();
    requestAnimationFrame(restore);
  }

  function stopTranslation(id: string) {
    if (translatingId !== id || !translationController || translationController.signal.aborted) return;
    translationProgress = '翻訳を停止しています…';
    translationController.abort();
  }

  async function executeTranslation(id: string) {
    if (!translationEnabled || active?.id !== id || translatingId || (kind !== 'markdown' && kind !== 'plain')) return;
    const source = active.draft.text;
    const plan = createTranslationPlan(source, kind === 'plain' ? 'text' : 'markdown');
    translationError = '';
    modal = null;
    if (!plan.texts.length) {
      translationError = '翻訳できる英語の本文が見つかりませんでした。';
      return;
    }
    const cached = translations.get(id);
    const replies = cached?.source === source && cached.total === plan.texts.length ? cached.replies.slice() : [];
    const resumeAt = replies.length;
    if (resumeAt >= plan.texts.length) return;
    const controller = new AbortController();
    translationController = controller;
    translatingId = id;
    translationProgress = '翻訳モデルを確認中…';
    let shown = resumeAt;
    let lastRender = -Infinity;
    const refreshDelay = Math.min(2600, 750 + source.length / 1000);
    const stillCurrent = () => translationEnabled && documents.some((doc) => doc.id === id && doc.draft.text === source);

    async function publish(force = false) {
      if (!replies.length || !stillCurrent() || replies.length === shown) return;
      if (!force && performance.now() - lastRender < refreshDelay) return;
      const first = shown === 0;
      const view = active?.id === id && showPreview && translatedDocumentId === id ? previewArticle : undefined;
      const anchor = view && readDocumentPosition(view);
      const generation = modeSwitch;
      const offsets = Array.from(view?.querySelectorAll('.table-scroll') ?? [], (table) => table.scrollLeft);
      const padded = plan.texts.map((_, index) => replies[index] ?? '');
      const text = applyTranslationPlan(plan, padded);
      const result = { id, source, text, replies: replies.slice(), total: plan.texts.length };
      translations = new Map(translations).set(id, result);
      shown = replies.length;
      lastRender = performance.now();
      if (first && active?.id === id) {
        await showTranslatedPreview(id, true);
      } else if (anchor && view) {
        await tick();
        if (active?.id === id && previewArticle === view && generation === modeSwitch && translatedDocumentId === id) {
          restoreDocumentPosition(view, anchor);
          view.querySelectorAll('.table-scroll').forEach((table, i) => { table.scrollLeft = offsets[i] ?? 0; });
        }
      }
      // Give scrolling, cancel, and the progressive paint a chance to run
      // even when the local engine answers quickly.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    try {
      if (resumeAt) await showTranslatedPreview(id, true);
      const result = await translateOffline(
        plan.texts.slice(resumeAt),
        (stage) => { if (!controller.signal.aborted) translationProgress = stage; },
        async (start, batch) => {
          if (!stillCurrent()) {
            controller.abort();
            return;
          }
          if (controller.signal.aborted) return;
          if (resumeAt + start !== replies.length) throw new Error('Out-of-order translation batch');
          for (const answer of batch) replies.push(answer);
          translationProgress = `英語から日本語に翻訳中…（${replies.length}/${plan.texts.length}）`;
          await publish();
        },
        controller.signal,
      );
      if (!controller.signal.aborted && stillCurrent()) {
        if (replies.length < plan.texts.length) {
          // Support adapters that only return a final result; keep the same
          // prefix and validate the overall length through applyTranslationPlan.
          replies.length = resumeAt;
          for (const answer of result) replies.push(answer);
          if (replies.length !== plan.texts.length) throw new Error('Incomplete translation result');
        }
        await publish(true);
      }
    } catch (error) {
      if (active?.id === id && stillCurrent() && !controller.signal.aborted) translationError = error instanceof OfflineTranslationError
        ? error.message : replies.length
          ? '翻訳を続けられませんでした。訳せた部分は表示したままです。'
          : '端末内で翻訳できませんでした。時間をおいてもう一度お試しください。';
    } finally {
      if (replies.length > shown && stillCurrent()) await publish(true);
      if (translationController === controller) {
        translationController = undefined;
        translatingId = '';
        translationProgress = '';
      }
    }
  }

  async function copySource() {
    try {
      await navigator.clipboard.writeText(active?.draft.text ?? '');
      notice = '原文をコピーしました';
    } catch (error) {
      notice = `コピーできませんでした: ${String(error)}`;
    }
  }

  function restoreLinkPosition(id: string) {
    const position = linkPositions.get(id);
    if (!position) return;
    mode = 'preview';
    void tick().then(() => {
      if (activeId !== id || !previewArticle) return;
      linkPositions.delete(id);
      const view = previewArticle;
      stopPreviewScroll?.();
      const restore = holdPreviewPosition(view, position, () => activeId === id && previewArticle === view);
      stopPreviewScroll = restore.stop;
      restore.restore();
    });
  }

  function removeDocument(id: string) {
    stopTranslation(id);
    hoveredLink = '';
    linkPositions.delete(id);
    browserLinkRoots.delete(id);
    const parent = linkOrigins.get(id);
    linkOrigins.delete(id);
    if (savedDocumentId === id) savedDocumentId = '';
    horizontalPositions.delete(id);
    if (translations.has(id)) {
      const remaining = new Map(translations);
      remaining.delete(id);
      translations = remaining;
    }
    if (translatedDocumentId === id) translatedDocumentId = '';
    translationError = '';
    if (documents.length === 1 && searchOpen) closeSearch();
    documents = documents.filter((doc) => doc.id !== id);
    if (activeId === id) {
      activeId = documents.some((doc) => doc.id === parent) ? parent! : (documents.at(-1)?.id ?? '');
      restoreLinkPosition(activeId);
    }
    if (previewEdit?.id === id) previewEdit = null;
    modal = null;
  }

  function closeDocument(id: string) {
    const doc = documents.find((entry) => entry.id === id);
    if (!doc || savingId === id) return;
    if (hasUnsaved(doc, previewEdit)) modal = { kind: 'discard', id };
    else removeDocument(id);
  }

  function selectDocument(id: string) {
    reloadRequestId = '';
    pullDistance = 0;
    hoveredLink = '';
    translationError = '';
    activeId = id;
    restoreLinkPosition(id);
    if (previewEdit?.id === id) mode = 'preview';
    saveMenuOpen = false;
    sidebarOpen = false;
  }

  function selectPalette(id: string) {
    selectedPaletteId = id;
    try {
      localStorage.setItem('yomu-color-palette', id);
    } catch {
      // Apply the palette for this session even when storage is unavailable.
    }
  }

  function reportHeading(owner: string, trail?: HeadingTrail) {
    if (headingOwner === owner && headingText?.parents === trail?.parents && headingText?.current === trail?.current) return;
    headingOwner = owner;
    headingText = trail;
  }

  async function saveSourceWrap(enabled: boolean) {
    const editor = sourceArticle;
    const id = active?.id;
    const anchor = editor && readDocumentPosition(editor);
    const offsets = id && horizontalPositions.get(id);
    if (enabled && editor && id) {
      horizontalPositions.set(id, { source: editor.scrollLeft, preview: offsets ? offsets.preview : [] });
    }
    sourceWrap = enabled;
    try {
      localStorage.setItem('yomu-source-wrap', String(enabled));
    } catch { notice = '原文の折り返し設定を端末に保持できませんでした。'; }
    await tick();
    if (!editor || editor !== sourceArticle || active?.id !== id || sourceWrap !== enabled) return;
    if (anchor) restoreDocumentPosition(editor, anchor);
    if (!enabled && offsets) editor.scrollLeft = offsets.source;
  }

  function saveHeadingSettings(enabled: boolean, depth: number) {
    headingTrailEnabled = enabled;
    headingDepth = depth;
    try {
      localStorage.setItem('yomu-heading-trail', JSON.stringify({ enabled, depth }));
    } catch { notice = '見出しの表示設定を端末に保持できませんでした。'; }
  }

  function selectTableMode(mode: 'fit' | 'scroll') {
    tableMode = mode;
    settingsOpen = false;
    sidebarOpen = false;
    try {
      localStorage.setItem('yomu-table-mode', mode);
    } catch {
      // Keep the selected table layout for this session when storage is unavailable.
    }
  }

  function setPreviewPermission(format: PreviewFormat, allowed: boolean) {
    previewPermissions = { ...previewPermissions, [format]: allowed };
    if (previewEdit && ((format === 'plain' && previewEdit.kind === 'plain') ||
      (format === 'table' && previewEdit.kind !== 'plain')) && !allowed &&
      previewEdit.value === previewEdit.initial) previewEdit = null;
    try { localStorage.setItem('yomu-preview-edit-permissions', JSON.stringify(previewPermissions)); }
    catch { notice = '編集設定を端末に保持できませんでした。'; }
  }

  function requestPreviewEdit(cell?: HTMLElement) {
    if (!active || !showPreview) return;
    if (previewEdit) {
      if (previewEdit.id !== active.id) notice = '別のタブに編集中の箇所があります。先に確定または取り消してください。';
      else document.querySelector<HTMLTextAreaElement>('.preview-editor textarea')?.focus({ preventScroll: true });
      return;
    }
    stopPreviewScroll?.();
    const position = previewArticle ? readPreviewPosition(previewArticle) : undefined;
    if (kind === 'plain' && previewPermissions.plain) {
      previewEdit = { id: active.id, kind, row: 0, column: 0,
        initial: active.draft.text, value: active.draft.text, position };
    } else if (cell && (kind === 'csv' || kind === 'tsv') && previewPermissions.table) {
      const [row, column] = (cell.dataset.yomuCell ?? '').split(':').map(Number);
      const value = parseDelimited(active.draft.text, kind === 'tsv' ? '\t' : ',')[row]?.[column];
      if (value === undefined) return;
      previewEdit = { id: active.id, kind, row, column, initial: value, value, position };
    }
    previewError = '';
  }

  function jumpToPreviewHeading(fragment: string) {
    if (!previewArticle) return;
    if (!fragment) { previewArticle.scrollTop = 0; return; }
    let heading: HTMLElement | undefined;
    if (translated && active) {
      // Fragment URLs still name the original heading; map to the same source
      // line in the translated preview, whose visible heading may have changed.
      const original = document.createElement('template');
      original.innerHTML = DOMPurify.sanitize(renderMarkdown(active.draft.text, syntaxDefinitions), { USE_PROFILES: { html: true } });
      const originalHeading = headingForFragment(original.content, fragment);
      heading = Array.from(previewArticle.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'))
        .find((element) => originalHeading?.dataset.sourceLine !== undefined &&
          element.dataset.sourceLine === originalHeading.dataset.sourceLine);
    }
    heading ??= headingForFragment(previewArticle, fragment);
    if (!heading) { notice = 'リンク先の見出しが見つかりません。'; return; }
    heading.scrollIntoView({ block: 'start', inline: 'nearest' });
  }

  async function openPreviewLink(href: string) {
    const origin = active;
    const link = classifyPreviewLink(href);
    hoveredLink = '';
    notice = '';
    if (link.kind === 'external') {
      try {
        if (isTauri()) await invoke('open_preview_url', { url: link.url });
        else window.open(link.url, '_blank', 'noopener,noreferrer');
      } catch { notice = 'リンクを外部ブラウザで開けませんでした。'; }
      return;
    }
    if (link.kind === 'anchor') { jumpToPreviewHeading(link.fragment); return; }
    if (link.kind === 'blocked' || !origin) { notice = 'このリンクはYONDEME.mdでは開けません。'; return; }
    const name = link.parts.at(-1)!;
    const position = previewArticle && readPreviewPosition(previewArticle);
    try {
      let linked: OpenedDocument;
      let browserLinkRoot: { root: FileSystemDirectoryHandle; parent: string[] } | undefined;
      if (isTauri()) {
        if (origin.target?.kind !== 'native') {
          notice = '相対リンクを開くには、リンク元をファイルとして開いてください。';
          return;
        }
        const source = origin.target.path;
        const bytes = await invoke<ArrayBuffer | number[]>('read_linked_document', { source, parts: link.parts });
        linked = { name, raw: decodeNativeUtf8(bytes),
          target: { kind: 'native', path: nativeLinkPath(source, link.parts), writable: false } };
      } else {
        const context = browserLinkRoots.get(origin.id);
        const picker = window as FilePickerWindow;
        if (!context && !picker.showDirectoryPicker) {
          notice = 'このブラウザでは相対リンクを直接開けません。リンク先を「ファイルを開く」から選んでください。';
          return;
        }
        const root = context?.root ?? await picker.showDirectoryPicker!({
          mode: 'read', startIn: origin.target?.kind === 'browser' ? origin.target.handle : undefined
        });
        if (!context) {
          try {
            const source = await root.getFileHandle(origin.name);
            if (origin.target?.kind === 'browser' && !await origin.target.handle.isSameEntry(source)) throw Error();
          } catch {
            notice = 'リンク元の文書が直接入っているフォルダを選んでください。';
            return;
          }
        }
        const parent = [...(context?.parent ?? [])];
        for (const part of link.parts.slice(0, -1)) {
          if (part === '..') {
            if (!parent.length) { notice = '選択したフォルダの外にあるファイルは開けません。'; return; }
            parent.pop();
          } else parent.push(part);
        }
        let directory = root;
        for (const part of parent) directory = await directory.getDirectoryHandle(part);
        const handle = await directory.getFileHandle(name);
        const file = await handle.getFile();
        if (file.size > 8 * 1024 * 1024) { notice = 'リンク先は8 MBを超えています。「ファイルを開く」から選んでください。'; return; }
        linked = { name, raw: await readUtf8(file), target: { kind: 'browser', handle } };
        browserLinkRoots.set(origin.id, { root, parent: context?.parent ?? [] });
        browserLinkRoot = { root, parent };
      }
      if (activeId !== origin.id) return;
      if (position) linkPositions.set(origin.id, position);
      await addDocuments([linked]);
      if (activeId !== origin.id) linkOrigins.set(activeId, origin.id);
      if (browserLinkRoot) browserLinkRoots.set(activeId, browserLinkRoot);
      const openedId = activeId;
      await tick();
      if (activeId !== openedId) return;
      if (link.fragment !== undefined && documentKind(name) === 'markdown') jumpToPreviewHeading(link.fragment);
      else if (openedId !== origin.id) currentView()?.scrollTo(0, 0);
    } catch (error) {
      if (wasCancelled(error)) return;
      notice = typeof error === 'string' ? error : 'リンク先のファイルを開けませんでした。ファイルの場所と権限を確認してください。';
    }
  }

  function needsImageFolder(html: string, owner: string | undefined, _revision: number) {
    return !!owner && !isTauri() && !!(window as FilePickerWindow).showDirectoryPicker &&
      html.includes('data-yomu-image=') && !browserLinkRoots.has(owner);
  }

  async function chooseImageFolder() {
    const origin = active;
    const picker = window as FilePickerWindow;
    if (!origin || !picker.showDirectoryPicker) return;
    try {
      const root = await picker.showDirectoryPicker({
        mode: 'read', startIn: origin.target?.kind === 'browser' ? origin.target.handle : undefined
      });
      const matches = await verifyBrowserImageFolder(root, origin.name, origin.draft.rawOnDisk,
        origin.target?.kind === 'browser' ? origin.target.handle : undefined);
      if (!matches) {
        if (activeId === origin.id) notice = '選んだフォルダのMarkdownは、開いている元の文書と内容が異なります。元のフォルダを選んでください。';
        return;
      }
      browserLinkRoots.set(origin.id, { root, parent: [] });
      if (activeId === origin.id) notice = '';
      imageFolderRevision++;
    } catch (error) {
      if (!wasCancelled(error) && activeId === origin.id) {
        notice = error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'ブラウザがフォルダの読み取りを許可しませんでした。'
          : '選んだフォルダから元のMarkdownを確認できませんでした。Markdownが直接入っているフォルダを選んでください。';
      }
    }
  }

  async function chooseAndroidImageFolder() {
    const origin = active;
    if (!origin || origin.target?.kind !== 'native' || androidImageFolderBusy) return;
    androidImageFolderBusy = true;
    try {
      const reply = await invoke<{ status: string }>('android_relative_image', {
        uri: origin.target.path, name: origin.name
      });
      if (reply.status === 'granted') {
        if (activeId === origin.id) notice = '';
        imageFolderRevision++;
      } else if (reply.status === 'reopen' && activeId === origin.id) {
        notice = '画像を表示するには、YONDEME.mdの「ファイルを開く」から元のMarkdownを選び直してください。';
      }
    } catch (error) {
      if (activeId === origin.id) notice = typeof error === 'string' ? error : 'フォルダの読み取りを許可できませんでした。';
    } finally {
      androidImageFolderBusy = false;
    }
  }

  function previewLocalImages(node: HTMLElement, initial: { owner: string; name: string; target?: Target; html: string; revision: number }) {
    let previous: typeof initial | undefined;
    let generation = 0;
    const urls: string[] = [];
    function clear() {
      generation++;
      for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    }
    function update(input: typeof initial) {
      if (previous && input.owner === previous.owner && input.name === previous.name && input.target === previous.target &&
        input.html === previous.html && input.revision === previous.revision) return;
      previous = input;
      imagePermissionOwner = '';
      androidImageFolderOwner = '';
      browserImageIssue = '';
      clear();
      const run = generation;
      const live = () => run === generation && node.isConnected;
      void tick().then(async () => {
        if (!live()) return;
        const browser = browserLinkRoots.get(input.owner);
        const native = isTauri() && input.target?.kind === 'native' ? input.target.path : undefined;
        const images = Array.from(node.querySelectorAll<HTMLImageElement>('img[data-yomu-image]'));
        if (images.length === 0) return;
        const perPreview = new Map<string, string>();
        let remainingBytes = 48 * 1024 * 1024;
        for (const image of images.slice(0, 48)) {
          if (!live()) return;
          const reference = image.dataset.yomuImage ?? '';
          const parts = localImageParts(reference);
          if (!parts) { image.title ||= 'PNG、JPEG、GIF、WebPの相対画像に対応しています。'; continue; }
          if (!native && !browser) { image.title ||= '画像を表示するには、Markdownが入っているフォルダへのアクセスが必要です。'; continue; }
          if (perPreview.has(reference)) { image.src = perPreview.get(reference)!; continue; }
          try {
            let blob: Blob;
            if (native?.startsWith('content://') && androidTauri()) {
              if (parts.includes('..')) {
                image.title = '開いているMarkdownのフォルダ外にある画像は読み込みません。';
                continue;
              }
              const result = await invoke<{ status: 'image'; mime: string; data: string } |
                { status: 'choose' | 'reopen' }>('android_relative_image', { uri: native, name: input.name, parts });
              if (!live()) return;
              if (result.status !== 'image') {
                if (result.status === 'choose') androidImageFolderOwner = input.owner;
                else imagePermissionOwner = input.owner;
                // The permission applies to the document, not the individual image.
                break;
              }
              blob = nativeImageBlob(result);
            } else {
              blob = native
                ? nativeImageBlob(await invoke<{ mime: string; data: string }>('read_linked_image', { source: native, parts }))
                : await imageFromFolder(browser!.root, browser!.parent, parts);
            }
            if (!live() || !node.contains(image)) return;
            if (blob.size > remainingBytes) { image.title ||= 'このプレビューの画像サイズ上限に達しました。'; continue; }
            remainingBytes -= blob.size;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            perPreview.set(reference, url);
            image.src = url;
            image.addEventListener('error', () => {
              if (!live()) return;
              image.title ||= '画像を表示できませんでした。';
              if (browser) browserImageIssue ||= '画像を表示できませんでした：' + reference.slice(0, 160);
            }, { once: true });
          } catch (error) {
            if (!live()) return;
            image.title ||= typeof error === 'string' ? error : '画像を読み込めませんでした。';
            image.classList.add('local-image-unavailable');
            if (browser) {
              const message = error instanceof DOMException && error.name === 'NotFoundError' ? 'フォルダ内に画像が見つかりません'
                : error instanceof DOMException && error.name === 'NotAllowedError' ? '画像の読み取りが許可されていません'
                : error instanceof Error && !(error instanceof DOMException) ? error.message : '画像を読み込めませんでした';
              browserImageIssue ||= message + '：' + reference.slice(0, 160);
            }
            if (typeof error === 'string' && /開き直し|選び直し/u.test(error)) imagePermissionOwner = input.owner;
          }
        }
      });
    }
    update(initial);
    return { update, destroy: clear };
  }

  function previewExtensions(node: HTMLElement, initial: { owner: string; rendered: string; markdown: boolean }) {
    let generation = 0;
    let controller: AbortController | undefined;
    let previous: typeof initial | undefined;
    function update(input: typeof initial) {
      if (previous?.rendered === input.rendered && previous.markdown === input.markdown) return;
      previous = input;
      const run = ++generation;
      controller?.abort();
      controller = input.markdown ? new AbortController() : undefined;
      const signal = controller?.signal;
      if (!signal) return;
      void tick().then(async () => {
        if (run !== generation) return;
        const refreshSearch = () => {
          if (!signal.aborted && searchOpen && !composingSearch && active &&
              visibleMode === 'preview') {
            queueSearch(searchQuery, active.id, active.draft.text, visibleMode, input.rendered);
          }
        };
        await Promise.all([
          hydratePreviewMath(node).then(refreshSearch),
          hydratePreviewDiagrams(node, signal, refreshSearch),
        ]);
      });
    }
    update(initial);
    return { update, destroy() { ++generation; controller?.abort(); } };
  }

  function previewActions(node: HTMLElement) {
    const footnotes = attachFootnotePreviews(node);
    const from = (target: EventTarget | null) => target instanceof Element
      ? target.closest<HTMLElement>('[data-yomu-cell], [data-yomu-plain]') : null;
    const anchor = (target: EventTarget | null) => target instanceof Element
      ? target.closest<HTMLAnchorElement>('a[href]') : null;
    const click = (event: MouseEvent) => {
      const link = anchor(event.target);
      if (link) {
        event.preventDefault();
        if (footnotes.handleClick(event, link) || jumpToFootnote(node, link)) { hoveredLink = ''; return; }
        const href = link.getAttribute('href');
        if (href) void openPreviewLink(href);
        return;
      }
      const hit = from(event.target);
      if (hit && window.getSelection()?.isCollapsed !== false) requestPreviewEdit(hit);
    };
    const keydown = (event: KeyboardEvent) => {
      const hit = from(event.target);
      if (hit?.hasAttribute('data-yomu-cell') && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        requestPreviewEdit(hit);
      }
    };
    const auxclick = (event: MouseEvent) => {
      if (event.button === 1 && anchor(event.target)) click(event);
    };
    const show = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        const link = anchor(event.target);
        hoveredLink = link && !link.closest('.footnote-ref, .footnote-backref') ? link.getAttribute('href') ?? '' : '';
      }
    };
    const hide = (event: PointerEvent) => {
      if (anchor(event.target) !== anchor(event.relatedTarget)) hoveredLink = '';
    };
    const leave = () => { hoveredLink = ''; };
    node.addEventListener('click', click);
    node.addEventListener('auxclick', auxclick);
    node.addEventListener('pointerover', show);
    node.addEventListener('pointerout', hide);
    node.addEventListener('pointerleave', leave);
    node.addEventListener('keydown', keydown);
    return { update: footnotes.close, destroy() {
      footnotes.destroy();
      leave();
      node.removeEventListener('click', click);
      node.removeEventListener('auxclick', auxclick);
      node.removeEventListener('pointerover', show);
      node.removeEventListener('pointerout', hide);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('keydown', keydown);
    }};
  }

  function cancelPreviewEdit() {
    const edit = previewEdit;
    const view = previewArticle;
    previewEdit = null;
    previewError = '';
    flushSession();
    if (!edit || !view) return;
    stopPreviewScroll?.();
    const restore = holdPreviewPosition(view, edit.position ?? readPreviewPosition(view),
      () => !previewEdit && active?.id === edit.id && showPreview && previewArticle === view);
    stopPreviewScroll = restore.stop;
    void tick().then(restore.restore);
  }

  function confirmPreviewEdit() {
    if (!previewEdit || previewEdit.id !== active?.id) return;
    const edit = previewEdit;
    try {
      const text = edit.kind === 'plain' ? edit.value
        : replaceDelimitedCell(active.draft.text, edit.kind === 'tsv' ? '\t' : ',', edit.row, edit.column, edit.value);
      editSource(edit.id, text);
      cancelPreviewEdit();
    } catch {
      previewError = edit.kind === 'tsv' ? 'TSVのセルには改行やタブを入れられません。' : 'セルを編集できませんでした。Sourceを確認してください。';
    }
  }

  function editPreviewValue(value: string) {
    if (!previewEdit) return;
    previewEdit = { ...previewEdit, value };
    previewError = '';
  }

  function placePreviewEditor(node: HTMLElement) {
    const viewport = window.visualViewport;
    const field = node.querySelector('textarea');
    function place() {
      const edit = previewEdit;
      if (!edit) return;
      const screen = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const originX = viewport?.offsetLeft ?? 0;
      const originY = viewport?.offsetTop ?? 0;
      const cell = edit.kind === 'plain' ? null : document.querySelector(
        '[data-yomu-cell="' + edit.row + ':' + edit.column + '"]')?.getBoundingClientRect();
      const width = Math.min(screen - 16, edit.kind === 'plain' ? 640 : Math.min(520, Math.max(280, cell?.width ?? 300)));
      const x = Math.max(originX + 8, Math.min(cell?.left ?? (originX + (screen - width) / 2), originX + screen - width - 8));
      node.style.width = width + 'px';
      node.style.maxHeight = Math.max(88, height - 16) + 'px';
      const panelHeight = Math.min(node.offsetHeight, height - 16);
      const y = Math.max(originY + 8, Math.min(cell?.top ?? (originY + 30), originY + height - panelHeight - 8));
      node.style.left = x + 'px';
      node.style.top = y + 'px';
    }
    place();
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.value.length, field.value.length);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return { destroy() {
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    }};
  }

  function previewKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelPreviewEdit();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void confirmPreviewEdit();
    } else if (event.key === 'Enter' && previewEdit?.kind === 'tsv') {
      event.preventDefault();
      previewError = 'TSVのセルは1行です。✓で確定してください。';
    }
  }
</script>

<svelte:window onbeforeunload={leavePage} onkeydown={keyboard} onresize={() => dismissFileMenu()} />

<svelte:head><meta name="description" content="ローカル文書向け Markdown ビューア PoC" /></svelte:head>

<div class:sidebar-open={sidebarOpen} class:desktop-sidebar-hidden={desktopSidebarHidden} class="app-shell">
  <aside id="file-sidebar" class="sidebar" aria-label="開いているファイル">
    <div class="sidebar-heading">
      <strong class="sidebar-brand">
        <svg class="sidebar-brand-icon" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <rect width="64" height="64" rx="14" />
          <path d="M29 12h4l-6 21h-4zm8 0h4l-6 21h-4zM23.714 16.5h20l-1.143 4h-20zm-2.285 8h20l-1.143 4h-20zM13 39h38v4.5H13zm0 9h29v4.5H13z" />
        </svg>
        <span>YONDEME<span class="sidebar-brand-extension">.md</span></span>
      </strong>
      <span class="sidebar-count">{documents.length} files</span>
      <button class="sidebar-close" aria-label="ファイル一覧を閉じる" onclick={() => (sidebarOpen = false)}>×</button>
    </div>
    <div class="settings-wrap">
      <button class="settings-toggle" aria-label="設定" title="設定" aria-expanded={settingsOpen} onclick={() => (settingsOpen = !settingsOpen)}>
        <span aria-hidden="true">⚙</span>
      </button>
      {#if settingsOpen}
        <button class="settings-scrim" aria-label="設定を閉じる" onclick={() => (settingsOpen = false)}></button>
        <section class="palette-menu" aria-label="設定">
          <div class="palette-menu-heading">
            <div><strong>設定</strong><small>配色と文書の表示</small></div>
            <button class="palette-close" aria-label="閉じる" onclick={() => (settingsOpen = false)}>×</button>
          </div>
          <label class="palette-select">配色
            <select aria-label="配色プリセット" value={selectedPaletteId} onchange={(event) => selectPalette(event.currentTarget.value)}>
              {#each palettes as palette (palette.id)}
                <option value={palette.id}>{palette.name}</option>
              {/each}
            </select>
          </label>
          <h2 class="settings-section-title table-settings-title">表の表示</h2>
          <div class="table-mode-options" role="group" aria-label="表の表示方法">
            <button class:selected={tableMode === 'fit'} aria-pressed={tableMode === 'fit'} onclick={() => selectTableMode('fit')}>画面幅に収める</button>
            <button class:selected={tableMode === 'scroll'} aria-pressed={tableMode === 'scroll'} onclick={() => selectTableMode('scroll')}>表を横スクロール</button>
          </div>
          <fieldset class="heading-settings">
            <legend>文書の表示</legend>
            <label><input type="checkbox" checked={compareViews}
              onchange={(event) => setCompareViews(event.currentTarget.checked)} />SourceとPreviewを左右に並べる</label>
            <small class="compare-help">幅が狭いときは、通常の切り替え表示になります。</small>
          </fieldset>
          <fieldset class="source-settings heading-settings">
            <legend>Sourceの表示</legend>
            <label><input type="checkbox" checked={sourceWrap}
              onchange={(event) => saveSourceWrap(event.currentTarget.checked)} />右端で折り返す</label>
          </fieldset>
          <fieldset class="heading-settings">
            <legend>Markdownの見出し</legend>
            <label><input type="checkbox" checked={headingTrailEnabled}
              onchange={(event) => saveHeadingSettings(event.currentTarget.checked, headingDepth)} />現在の見出しを表示</label>
            <label class="heading-depth">表示の深さ
              <select value={headingDepth} disabled={!headingTrailEnabled}
                onchange={(event) => saveHeadingSettings(headingTrailEnabled, Number(event.currentTarget.value))}>
                {#each headingDepths as depth}<option value={depth}>H{depth}まで</option>{/each}
              </select>
            </label>
          </fieldset>
          <fieldset class="syntax-settings">
            <legend>シンタックスハイライト</legend>
            <button type="button" class="open-button syntax-import" disabled={importingSyntax} onclick={importSyntax}>言語定義（JSON）をインポート</button>
            <input bind:this={syntaxInput} type="file" accept=".json,application/json" hidden
              onchange={(event) => importBrowserSyntax(event.currentTarget)} />
            <small>標準: Shell / Python / JSON</small>
            {#if syntaxDefinitions.length}
              <ul>
                {#each syntaxDefinitions as definition (definition.language)}
                  <li><span>{[definition.language, ...definition.aliases].join(', ')}</span>
                    <button type="button" aria-label={definition.language + ' の定義を削除'} onclick={() => removeSyntax(definition.language)}>×</button>
                  </li>
                {/each}
              </ul>
            {/if}
            {#if syntaxNotice}<small role="status" class="syntax-notice">{syntaxNotice}</small>{/if}
          </fieldset>
          <fieldset class="heading-settings experimental-settings">
            <legend>試験的な機能</legend>
            <label><input type="checkbox" checked={translationEnabled}
              onchange={(event) => setTranslationEnabled(event.currentTarget.checked)} />翻訳機能を有効化する</label>
            <small>端末内で英語を日本語に訳します。訳文には誤りが含まれることがあります。</small>
          </fieldset>
          <fieldset class="preview-settings">
            <legend>プレビューで編集を許可する形式</legend>
            {#each previewFormats as option}
              <label><input type="checkbox" checked={previewPermissions[option.id]}
                onchange={(event) => setPreviewPermission(option.id, event.currentTarget.checked)} />
                {option.label}{#if !option.available}<small>（今後対応）</small>{/if}</label>
            {/each}
          </fieldset>
        </section>
      {/if}
    </div>
    <div class="file-actions">
      <button class="open-button" type="button" disabled={!sessionReady} onclick={createDocument}>新規作成</button>
      <button class="open-button" type="button" disabled={!sessionReady} onclick={chooseFiles}>ファイルを開く</button>
    </div>
    <input bind:this={fileInput} type="file" accept={acceptedExtensions.join(',')} multiple hidden onchange={(event) => openFiles(event.currentTarget.files)} />
    <nav class="file-list">
      {#each documents as doc (doc.id)}
        <div class:active={doc.id === activeId} class="file-row">
          <button class="file-name" use:fileTabMenu={doc.id} aria-haspopup="true" aria-expanded={fileMenu?.id === doc.id} aria-label={hasUnsaved(doc, previewEdit) ? '未保存: ' + doc.name : doc.name}
            onclick={() => selectDocument(doc.id)}>
            {#if hasUnsaved(doc, previewEdit)}<span class="dirty-dot" aria-hidden="true">●</span>{/if}
            <span class="file-name-window" use:scrollFileName={doc.id === activeId ? doc.name : null}><span class="file-name-text">{doc.name}</span></span>
          </button>
          <button class="close-button" aria-label="{doc.name} を閉じる" disabled={savingId === doc.id}
            onclick={() => closeDocument(doc.id)}>×</button>
        </div>
      {/each}
    </nav>
    <small class="sidebar-version" aria-label={"バージョン " + appVersion}>v{appVersion}</small>
  </aside>
  {#if sidebarOpen}<button class="sidebar-scrim" aria-label="メニューを閉じる" onclick={() => (sidebarOpen = false)}></button>{/if}

  <main class="workspace" bind:clientWidth={workspaceWidth}>
    <header class="toolbar">
      <button type="button" class="desktop-sidebar-toggle" onclick={toggleDesktopSidebar}
        aria-controls="file-sidebar" aria-expanded={!desktopSidebarHidden}
        aria-label={desktopSidebarHidden ? '左ペインを開く' : '左ペインを閉じる'}
        title={desktopSidebarHidden ? '左ペインを開く' : '左ペインを閉じる'}>{desktopSidebarHidden ? '»' : '«'}</button>
      <button class="mobile-files" onclick={() => (sidebarOpen = !sidebarOpen)} aria-label={sidebarOpen ? 'ファイル一覧を閉じる' : 'ファイル一覧を開く'} aria-expanded={sidebarOpen}>☰</button>
      <div class="document-title-group">
        <strong class="document-title">{active?.name ?? '文書を開いてください'}</strong>
        {#if active?.newFile}
          <button type="button" class="rename-button" aria-label="ファイル名を変更" title="ファイル名を変更"
            disabled={savingId === active.id} onclick={beginRename}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
              <path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4" />
            </svg>
          </button>
        {/if}
        {#if active && savedDocumentId === active.id && !hasUnsaved(active, previewEdit)}
          <span class="save-status" role="status" title={active.name + ' を保存しました。'}>保存しました</span>
        {/if}
      </div>
      {#if active}
        <div class="save-control">
          <button type="button" class="toolbar-icon properties-toggle" aria-label="プロパティ" title="ファイルのプロパティ" onclick={() => active && showProperties(active.id)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>
            </svg>
          </button>
          <button class="save-toggle" type="button" aria-label="保存メニュー" title="保存メニュー"
            aria-expanded={saveMenuOpen} disabled={savingId !== null} onclick={() => (saveMenuOpen = !saveMenuOpen)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 3h13l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-8h10v8m-3-18v4"/>
            </svg>
          </button>
          {#if saveMenuOpen}
            <button class="save-scrim" type="button" aria-label="保存メニューを閉じる" onclick={() => (saveMenuOpen = false)}></button>
            <div class="save-options" role="group" aria-label="保存方法">
              <button type="button" onclick={() => saveDocument(false)}>保存</button>
              <button type="button" onclick={() => saveDocument(true)}>名前をつけて保存</button>
            </div>
          {/if}
        </div>
      {/if}
      <div class="toolbar-actions">
        <button type="button" class="search-toggle" bind:this={searchButton} aria-label="文書内を検索" title="文書内を検索" aria-expanded={searchOpen} disabled={!active} onclick={() => searchOpen ? closeSearch() : openSearch()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
        </button>
        <button type="button" class="toolbar-icon" aria-label="原文をコピー" title="原文をコピー" disabled={!active} onclick={copySource}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h1"/>
          </svg>
        </button>
        {#if translationEnabled}
        <button type="button" class="toolbar-icon translation-toggle" aria-pressed={showPreview && !!translated} aria-label={showPreview && translated ? '原文のプレビューに戻る' : '文書を日本語に翻訳'}
          title={showPreview && translated ? '原文のプレビューに戻る' : '文書を日本語に翻訳'}
          disabled={!active || (kind !== 'markdown' && kind !== 'plain') || (!!translatingId && cachedTranslation?.source !== active.draft.text) || previewEdit?.id === active.id} onclick={translationButton}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path class:current-language={!(showPreview && translated)} d="m2.5 12 3.4-8 3.4 8m-5.6-2.7h4.4"/>
            <path class:current-language={showPreview && !!translated} d="M15.7 11.5h.1m-4.2 2.3h9.2m-2.2.2c-.7 3.4-3 5.7-6.7 7.3m1.7-5.7c1.6 2.7 3.7 4.3 7 5.7"/>
            <path d="M12 5h7m-2.6-2.4L19 5l-2.6 2.4M10 18H4m2.4-2.4L4 18l2.4 2.4"/>
          </svg>
        </button>
        {/if}
        {#if comparing}
          <button type="button" class="compare-toggle" title="左右表示を終了" aria-label="左右表示を終了"
            onclick={() => setCompareViews(false)}>左右表示を終了</button>
        {:else}
          <div class="segmented" aria-label="表示モード">
            <button class:selected={visibleMode === 'source'} onclick={() => switchMode('source')}>Source</button>
            <button class:selected={visibleMode === 'preview'} disabled={kind === 'text'} onclick={() => switchMode('preview')}>Preview</button>
          </div>
        {/if}
      </div>
    </header>
    {#if searchOpen}
      <form class="document-search" role="search" aria-label="文書内検索"
        onsubmit={(event) => { event.preventDefault(); showHit(currentHit + 1); }}>
        <input bind:this={searchInput} bind:value={searchQuery} type="search" aria-label="検索語" placeholder={comparing ? "Preview内を検索" : "文書内を検索"}
          spellcheck="false" autocapitalize="off" autocomplete="off" enterkeyhint="search"
          oncompositionstart={() => { composingSearch = true; window.clearTimeout(searchTimer); ++searchGeneration; }}
          oncompositionend={() => { composingSearch = false; }}
          onkeydown={(event) => {
            if (event.key === 'Enter' && event.isComposing) event.preventDefault();
            else if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); showHit(currentHit - 1); }
          }} />
        <output aria-live="polite">{searchQuery ? (hitCount ? (currentHit + 1) + ' / ' + hitCount : '0 件') : ''}</output>
        <button type="button" disabled={!hitCount} aria-label="前の一致" title="前の一致" onclick={() => showHit(currentHit - 1)}>↑</button>
        <button type="submit" disabled={!hitCount} aria-label="次の一致" title="次の一致">↓</button>
        <button type="button" aria-label="検索を閉じる" title="検索を閉じる" onclick={closeSearch}>×</button>
      </form>
    {/if}
    {#if storageFailed}<p class="notice" role="status">下書きを端末に保持できません。アプリを閉じる前に必要な内容を保存してください。</p>{/if}
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
    {#if reloadRequestId && reloadRequestId === active?.id}
      <div class="reload-file-action">
        <button type="button" class="open-button" onclick={() => reloadInput.click()}>元のファイルを選び直す</button>
        <button type="button" class="open-button" onclick={() => { reloadRequestId = ''; notice = ''; }}>キャンセル</button>
      </div>
    {/if}
    <input bind:this={reloadInput} type="file" accept={acceptedExtensions.join(',')} hidden
      onchange={(event) => reloadFromPicker(event.currentTarget)} />
    {#if translationEnabled && translationProgress && translatingId === active?.id}
      <div class="notice translation-progress">
        <span role="status">{translationProgress}</span>
        <button type="button" disabled={translationProgress === '翻訳を停止しています…'} onclick={() => stopTranslation(translatingId)}>停止</button>
      </div>
    {:else if translationEnabled && translationError}
      <p class="notice" role="status">{translationError}</p>
    {/if}
    {#if active}
      <div class="document-panes" class:comparing
        use:syncSplitScroll={{ enabled: comparing, owner: active.id, source: sourceArticle, preview: previewArticle, leading: visibleMode }}>
      {#if showSource}
        <div class="source-pane">
        {#if comparing}<div class="pane-label" aria-hidden="true">Source</div>{/if}
        {#key active.id}
          <textarea bind:this={sourceArticle} class="source-view" class:source-wrap={sourceWrap} wrap={sourceWrap ? 'soft' : 'off'} value={active.draft.text} aria-label="原文" spellcheck="false"
            readonly={previewEdit?.id === active.id}
            autocapitalize="off" autocomplete="off" oninput={(event) => editSource(active.id, event.currentTarget.value)}></textarea>
        {/key}
        </div>
      {/if}
      {#if showPreview}
        <div class="preview-pane">
        {#if comparing}<div class="pane-label" aria-hidden="true">Preview</div>{/if}
        {#if translated}
          <div class="translation-status">
            <span>{translated.replies.length === translated.total ? '日本語訳・端末内' : '日本語訳・未翻訳の箇所は原文で表示'}</span>
            {#if translated.replies.length < translated.total && !translatingId}
              <button type="button" onclick={() => executeTranslation(active.id)}>残りを翻訳</button>
            {/if}
            {#if androidTauri()}
              <img src={googleTranslationAttribution} width="160" height="23" alt="Powered by Google Translate" />
            {/if}
          </div>
        {/if}
        <div class="preview-shell">
        {#if pullDistance > 0 || refreshingId === active.id}
          <div class="pull-refresh-marker" class:pull-ready={pullDistance >= PULL_REFRESH_THRESHOLD}
            style:transform={'translate(-50%, ' + Math.min(32, pullDistance * 0.35) + 'px)'} aria-hidden="true">
            <span>{refreshingId === active.id ? '◌' : '↓'}</span>
            {refreshingId === active.id ? '更新中…' : pullDistance >= PULL_REFRESH_THRESHOLD ? '離して更新' : '引っぱって更新'}
          </div>
        {/if}
        {#if kind === 'markdown' && headingTrailEnabled && headingOwner === active.id && headingText}
          <div class="preview-heading-trail" aria-label="現在の見出し"
            title={headingText.parents ? headingText.parents + ' › ' + headingText.current : headingText.current}>
            {#if headingText.parents}
              <span class="preview-heading-parents">{headingText.parents}</span><span aria-hidden="true">›</span>
            {/if}
            <strong>{headingText.current}</strong>
          </div>
        {/if}
        <article bind:this={previewArticle} class:heading-trail-enabled={kind === 'markdown' && headingTrailEnabled}
          class:tables-fit={tableMode === 'fit'} class="document-view markdown-body"
          use:pullRefresh={{ enabled: sessionReady && !sidebarOpen && !settingsOpen && !modal && !refreshingId &&
            previewEdit?.id !== active.id, onPull: (distance) => { pullDistance = distance; }, onRefresh: requestDocumentReload }}
          use:keepTableWidths={{ rendered, tableMode }} use:previewActions={rendered}
          use:previewExtensions={{ owner: active.id, rendered, markdown: kind === 'markdown' }}
          use:previewLocalImages={{ owner: active.id, name: active.name, target: active.target, html: rendered, revision: imageFolderRevision }}
          use:trackHeadingTrail={{ enabled: kind === 'markdown' && headingTrailEnabled, depth: headingDepth, owner: active.id, rendered, report: reportHeading }}>
          {#if kind === 'plain'}
            {#if previewPermissions.plain && !translated}<button class="plain-edit-button" data-yomu-plain type="button">本文を編集</button>{/if}
            <pre class="plain-preview" data-yomu-plain={previewPermissions.plain && !translated ? '' : undefined}>{translated?.text ?? active.draft.text}</pre>
          {:else if preview?.error}
            <p role="status">{preview.message}</p>
          {:else if preview?.message}
            <p>{preview.message}</p>
          {:else}
            {#if showImageFolder || browserImageIssue}
              {#if browserImageIssue}<p role="status" class="preview-notice">{browserImageIssue}</p>{/if}
              <button class="choose-image-folder" type="button" onclick={chooseImageFolder}>{browserImageIssue ? '画像のフォルダを選び直す' : '相対画像のフォルダを選ぶ'}</button>
            {:else if androidImageFolderOwner === active.id}
              <div class="image-folder-request">
                <p>相対画像を表示するには、<strong>{active.name}</strong> が入っているフォルダの読み取りを許可してください。本文だけなら許可は不要です。</p>
                <button class="choose-image-folder" type="button" disabled={androidImageFolderBusy} onclick={chooseAndroidImageFolder}>画像の読み取りを許可</button>
              </div>
            {:else if imagePermissionOwner === active.id}<button class="choose-image-folder" type="button" onclick={chooseFiles}>画像を表示するために元のMarkdownを開き直す</button>{/if}
            {@html rendered}
          {/if}
        </article>
        {#if hoveredLink}<div class="link-preview" aria-hidden="true">{hoveredLink}</div>{/if}
        </div>
        </div>
      {/if}
      </div>
    {:else}
      <div class="empty-state"><h1>文書を開く</h1><p>Markdown、テキスト、JSON、CSV、TSV ファイルを選択してください。</p><button class="open-button" onclick={chooseFiles}>ファイルを選ぶ</button></div>
    {/if}
    {#if previewEdit && previewEdit.id === active?.id && showPreview}
      <section class="preview-editor" aria-label={previewEdit.kind === 'plain' ? '本文を編集' : 'セルを編集'} use:placePreviewEditor>
        <label for="preview-input">{previewEdit.kind === 'plain' ? '本文を編集' : ((previewEdit.row + 1) + '行 ' + (previewEdit.column + 1) + '列を編集')}</label>
        <textarea id="preview-input" rows={previewEdit.kind === 'tsv' ? 1 : 4} value={previewEdit.value} spellcheck="false"
          onkeydown={previewKey} oninput={(event) => editPreviewValue(event.currentTarget.value)}></textarea>
        {#if previewError}<small role="status">{previewError}</small>{/if}
        <div class="preview-editor-actions">
          <button type="button" aria-label="編集を取り消す" title="編集を取り消す" onclick={cancelPreviewEdit}>×</button>
          <button type="button" aria-label="編集を確定" title="編集を確定" onclick={confirmPreviewEdit}>✓</button>
        </div>
      </section>
    {/if}
  </main>
</div>

{#if fileMenu}
  <button type="button" class="file-context-scrim" tabindex="-1" aria-label="ファイルメニューを閉じる" onpointerdown={() => (fileMenuScrimPressed = true)}
    onpointercancel={() => (fileMenuScrimPressed = false)} onclick={(event) => { if (fileMenuScrimPressed || event.detail === 0) dismissFileMenu(true); }}></button>
  <div class="file-context-menu" role="menu" aria-label="ファイル操作" style:left={fileMenu.x + 'px'} style:top={fileMenu.y + 'px'}>
    <button type="button" role="menuitem" onclick={() => fileMenu && showProperties(fileMenu.id)}>プロパティ</button>
  </div>
{/if}

{#if modal}
  <dialog class="document-dialog" use:showModal aria-labelledby="document-dialog-title"
    oncancel={(event) => { event.preventDefault(); modal = null; }}>
    {#if modal.kind === 'properties' && properties}
      <h2 id="document-dialog-title">ファイルのプロパティ</h2>
      <p class="properties-name">{properties.name}</p>
      <dl class="properties-fields" aria-busy={properties.loading}>
        <dt>形式</dt><dd>{properties.format}</dd>
        <dt>{properties.locationLabel}</dt><dd>{properties.location}</dd>
        <dt>文字コード</dt><dd>UTF-8{properties.bom ? '（BOMあり）' : ''}</dd>
        <dt>ファイルサイズ</dt><dd>{properties.newFile ? '未保存' : properties.metadata.size == null ? (properties.loading ? '取得中…' : '取得できません') : properties.metadata.size.toLocaleString('ja-JP') + ' バイト'}</dd>
        <dt>作成日時</dt><dd>{properties.loading ? '取得中…' : formatPropertyDate(properties.metadata.created)}</dd>
        <dt>更新日時</dt><dd>{properties.loading ? '取得中…' : formatPropertyDate(properties.metadata.modified)}</dd>
        <dt>作成者</dt><dd>{properties.declared.author ?? '記載なし'}</dd>
        <dt>作成アプリ</dt><dd>{properties.declared.application ?? '記載なし'}</dd>
        <dt>総行数</dt><dd>{properties.stats.lines.toLocaleString('ja-JP')} 行</dd>
        <dt>総文字数</dt><dd>{properties.stats.characters.toLocaleString('ja-JP')} 文字</dd>
      </dl>
      <p class="properties-caption">行数・文字数は現在の原文から集計します。文字数に改行・BOMは含みません。{properties.unsaved ? ' 保存前の編集はファイルサイズや日時に反映されません。' : ''}</p>
      <div class="dialog-actions"><button type="button" onclick={() => (modal = null)}>閉じる</button></div>
    {:else if modal.kind === 'discard'}
      <h2 id="document-dialog-title">未保存の変更があります</h2>
      <p>変更を破棄して、このファイルを閉じますか？</p>
      <div class="dialog-actions">
        <button type="button" onclick={() => (modal = null)}>キャンセル</button>
        <button type="button" onclick={() => modal && removeDocument(modal.id)}>破棄して閉じる</button>
      </div>
    {:else if modal.kind === 'translate'}
      <h2 id="document-dialog-title">文書を日本語に翻訳</h2>
      <p>英語の本文を端末内で翻訳します。必要な場合は最初に言語モデルをダウンロードします{import.meta.env.MODE === 'windows' ? '（約253 MB）' : ''}。本文は外部へ送らず、元ファイルも変更しません。</p>
      <div class="dialog-actions">
        <button type="button" onclick={() => (modal = null)}>キャンセル</button>
        <button type="button" onclick={() => modal && executeTranslation(modal.id)}>{androidTauri() ? 'Google 翻訳で翻訳' : '翻訳する'}</button>
      </div>
    {:else if modal.kind === 'rename'}
      <h2 id="document-dialog-title">ファイル名を変更</h2>
      <form onsubmit={(event) => { event.preventDefault(); if (modal) finishRename(modal.id); }}>
        <label>ファイル名（拡張子を含む） <input type="text" required bind:value={renameValue} /></label>
        {#if renameError}<p role="alert">{renameError}</p>{/if}
        <div class="dialog-actions">
          <button type="button" onclick={() => (modal = null)}>キャンセル</button>
          <button type="submit">確定</button>
        </div>
      </form>
    {:else}
      <h2 id="document-dialog-title">名前をつけて保存</h2>
      <p>このブラウザーでは、元ファイルを変更せずコピーをダウンロードします。</p>
      <form onsubmit={(event) => { event.preventDefault(); if (modal) downloadCopy(modal.id); }}>
        <label>ファイル名 <input type="text" required bind:value={downloadName} /></label>
        <div class="dialog-actions">
          <button type="button" onclick={() => (modal = null)}>キャンセル</button>
          <button type="submit">ダウンロード</button>
        </div>
      </form>
    {/if}
  </dialog>
{/if}
