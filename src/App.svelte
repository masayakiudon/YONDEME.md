<script lang="ts">
  import { onMount } from 'svelte';
  import { invoke, isTauri } from '@tauri-apps/api/core';
  import { listen } from '@tauri-apps/api/event';
  import { open } from '@tauri-apps/plugin-dialog';
  import { readTextFile } from '@tauri-apps/plugin-fs';
  import MarkdownIt from 'markdown-it';
  import taskLists from 'markdown-it-task-lists';
  import DOMPurify from 'dompurify';
  import { parseCsv } from './csv';

  const documentExtensions = ['md', 'markdown', 'txt', 'json', 'csv'];
  const acceptedExtensions = documentExtensions.map((extension) => '.' + extension);

  function documentKind(name: string): 'markdown' | 'csv' | 'text' {
    if (/\.(md|markdown)$/i.test(name)) return 'markdown';
    if (/\.csv$/i.test(name)) return 'csv';
    return 'text';
  }

  function csvPreview(text: string) {
    try {
      return parseCsv(text);
    } catch {
      return null;
    }
  }

  type Document = { id: string; name: string; text: string };
  type Palette = {
    id: string;
    name: string;
    swatches: string[];
    variables: Record<string, string>;
  };

  const parser = new MarkdownIt({ html: false, linkify: true, breaks: false }).use(taskLists, { enabled: false });
  parser.renderer.rules.table_open = (tokens, index, options, _env, renderer) =>
    `<div class="table-scroll">${renderer.renderToken(tokens, index, options)}`;
  parser.renderer.rules.table_close = (tokens, index, options, _env, renderer) =>
    `${renderer.renderToken(tokens, index, options)}</div>`;
  const sample = `# Yomu\n\nローカル文書を軽快に読むための **Markdown ビューア** です。\n\n## 主な記法\n\n- 箇条書きとチェックリスト\n- インラインコード: \`npm run dev\`\n- [Markdown](https://commonmark.org/) リンク\n\n| 機能 | 状態 |\n| --- | --- |\n| Source / Preview | 試作中 |\n| 表の横スクロール | 対応 |\n\n\u0060\u0060\u0060ts\nconst viewer = "local-first";\n\u0060\u0060\u0060\n`;
  const palettes: Palette[] = [
    {
      id: 'red',
      name: '赤系（デフォルト）',
      swatches: ['#82393f', '#a94b52', '#ca777c', '#e3b6b7', '#f4e8e5', '#fbf7f6'],
      variables: {
        '--page': '#faf8f7', '--surface': '#ffffff', '--sidebar': '#f5f2f0', '--text': '#262322',
        '--line': '#e5dedb', '--heading-rule': '#d8cdcc', '--muted': '#756d69',
        '--accent': '#a94b52', '--accent-strong': '#82393f', '--accent-soft': '#f4e8e5', '--accent-tint': '#e9e1de'
      }
    },
    {
      id: 'blue',
      name: '青系',
      swatches: ['#315985', '#4778b5', '#789dcb', '#afc5e0', '#e5edf7', '#f6f9fc'],
      variables: {
        '--page': '#f8fafc', '--surface': '#ffffff', '--sidebar': '#f1f5f9', '--text': '#222831',
        '--line': '#dce3eb', '--heading-rule': '#ccd7e4', '--muted': '#687587',
        '--accent': '#4778b5', '--accent-strong': '#315985', '--accent-soft': '#e5edf7', '--accent-tint': '#dce7f3'
      }
    },
    {
      id: 'green',
      name: '緑系',
      swatches: ['#37664d', '#4d8b66', '#79aa8b', '#b1cdbb', '#e5f0e8', '#f7fbf8'],
      variables: {
        '--page': '#f8fbf8', '--surface': '#ffffff', '--sidebar': '#f0f5f1', '--text': '#252a26',
        '--line': '#dce5de', '--heading-rule': '#cddbd1', '--muted': '#6d786f',
        '--accent': '#4d8b66', '--accent-strong': '#37664d', '--accent-soft': '#e5f0e8', '--accent-tint': '#dce9df'
      }
    },
    {
      id: 'neutral',
      name: '無彩色',
      swatches: ['#4f565b', '#717a80', '#969da1', '#bfc4c7', '#e9ebec', '#f8f9f9'],
      variables: {
        '--page': '#fafafa', '--surface': '#ffffff', '--sidebar': '#f3f4f4', '--text': '#292b2d',
        '--line': '#e1e3e4', '--heading-rule': '#d4d7d9', '--muted': '#74797c',
        '--accent': '#717a80', '--accent-strong': '#4f565b', '--accent-soft': '#eceeef', '--accent-tint': '#e1e4e6'
      }
    },
    {
      id: 'amber',
      name: '橙系',
      swatches: ['#8c4c1b', '#bd6a2b', '#d99155', '#e9bb95', '#f5e9dc', '#fcf8f3'],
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

  let documents: Document[] = [{ id: createDocumentId(), name: 'Welcome.md', text: sample }];
  let activeId = documents[0].id;
  let mode: 'preview' | 'source' = 'preview';
  let selectedPaletteId = 'red';
  let tableMode: 'fit' | 'scroll' = 'scroll';
  let settingsOpen = false;
  let sidebarOpen = false;
  let notice = '';
  let fileInput: HTMLInputElement;
  $: active = documents.find((doc) => doc.id === activeId) ?? documents[0];
  $: selectedPalette = palettes.find((palette) => palette.id === selectedPaletteId) ?? palettes[0];
  $: kind = active ? documentKind(active.name) : 'text';
  $: visibleMode = kind === 'text' ? 'source' : mode;
  $: rendered = kind === 'markdown' && visibleMode === 'preview'
    ? DOMPurify.sanitize(parser.render(active?.text ?? ''), { USE_PROFILES: { html: true } })
    : '';
  $: csvRows = kind === 'csv' && visibleMode === 'preview' ? csvPreview(active?.text ?? '') : [];
  $: if (typeof document !== 'undefined' && selectedPalette) {
    for (const [variable, value] of Object.entries(selectedPalette.variables)) {
      document.documentElement.style.setProperty(variable, value);
    }
  }

  type LaunchHandle = { getFile(): Promise<File> };
  type LaunchQueueWindow = Window & {
    launchQueue?: { setConsumer(consumer: (params: { files: LaunchHandle[] }) => void): void };
  };
  onMount(() => {
    try {
      const storedPalette = localStorage.getItem('yomu-color-palette');
      if (storedPalette && palettes.some((palette) => palette.id === storedPalette)) {
        selectedPaletteId = storedPalette;
      }
      const storedTableMode = localStorage.getItem('yomu-table-mode');
      if (storedTableMode === 'fit' || storedTableMode === 'scroll') tableMode = storedTableMode;
    } catch {
      // Keep the default palette when storage is unavailable.
    }

    if (isTauri()) {
      let active = true;
      let unlisten = () => {};
      void listen<string[]>('files-opened', (event) => {
        void openNativeFiles(event.payload);
      }).then((stop) => {
        if (active) unlisten = stop;
        else stop();
      });
      void invoke<string[]>('opened_files')
        .then(openNativeFiles)
        .catch((error) => {
          notice = `共有されたファイルを取得できませんでした: ${String(error)}`;
        });
      return () => {
        active = false;
        unlisten();
      };
    }

    (window as LaunchQueueWindow).launchQueue?.setConsumer(({ files }) => {
      void openFiles(files.map(async (handle) => handle.getFile()));
    });
  });

  async function openNativeFiles(urls: string[]) {
    const opened = await Promise.allSettled(urls.map(async (url) => {
      const parsed = new URL(url);
      if (parsed.protocol !== 'content:' && parsed.protocol !== 'file:') {
        throw new Error('この形式のファイルURLは開けません');
      }
      const name = await nativeFileName(url);
      return { name, text: await readTextFile(url) };
    }));
    const files = opened.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
    if (files.length) addDocuments(files);
    const failure = opened.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') {
      notice = `共有されたファイルを開けませんでした: ${String(failure.reason)}`;
    }
  }

  async function openFiles(input?: FileList | File[] | Promise<File>[] | null) {
    if (input == null) return;
    const files = await Promise.all(Array.from(input));
    addDocuments(await Promise.all(files.map(async (file) => ({ name: file.name, text: await file.text() }))));
    fileInput.value = '';
  }

  async function chooseFiles() {
    document.body.classList.remove('show-files');
    if (!isTauri()) {
      fileInput.click();
      return;
    }
    try {
      const isAndroidTauri = /Android/i.test(navigator.userAgent);
      const selected = await open({
        multiple: true,
        directory: false,
        // Android's document picker cannot filter by file extension reliably.
        filters: isAndroidTauri ? [] : [{ name: 'Documents', extensions: documentExtensions }]
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const results = await Promise.allSettled(paths.map(async (path) => ({
        name: await nativeFileName(path),
        text: await readTextFile(path)
      })));
      const loaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
      if (loaded.length) addDocuments(loaded);
      const failure = results.find((result) => result.status === 'rejected');
      if (failure?.status === 'rejected') {
        notice = loaded.length
          ? `一部のファイルを開けませんでした: ${String(failure.reason)}`
          : `ファイルを開けませんでした: ${String(failure.reason)}`;
      }
    } catch (error) {
      notice = `ファイルを開けませんでした: ${String(error)}`;
    }
  }

  async function nativeFileName(path: string) {
    let candidate = path.split(/[\\/]/).pop() ?? '';
    try {
      const uri = new URL(path);
      const decodedPath = decodeURIComponent(uri.pathname);
      candidate = decodedPath.split('/').filter(Boolean).pop() ?? candidate;
    } catch {
      try {
        candidate = decodeURIComponent(candidate);
      } catch {
        // Keep the original final path segment if it is not URI-encoded.
      }
    }

    if (path.startsWith('content://') && isTauri() && /Android/i.test(navigator.userAgent)) {
      try {
        const displayName = await invoke<string | null>('android_document_name', { uri: path });
        if (displayName) return displayName;
      } catch {
        // Fall back to the URI path when native display-name lookup is unavailable.
      }
    }

    if (acceptedExtensions.some((extension) => candidate.toLowerCase().endsWith(extension))) return candidate;
    // Some providers expose an opaque document ID instead of a filename.
    if (path.startsWith('content://') && !/\.[a-z0-9]{1,8}$/i.test(candidate)) return 'Markdown.md';
    return candidate || 'Document';
  }

  function addDocuments(files: Array<{ name: string; text: string }>) {
    let opened = 0;
    notice = '';
    for (const file of files) {
      if (!acceptedExtensions.some((extension) => file.name.toLowerCase().endsWith(extension))) continue;
      const existing = documents.find((doc) => doc.name === file.name);
      const doc = existing ?? { id: createDocumentId(), name: file.name, text: file.text };
      if (existing) {
        documents = documents.map((opened) => opened.id === existing.id ? { ...opened, text: file.text } : opened);
      } else {
        documents = [...documents, doc];
      }
      activeId = doc.id;
      if (documentKind(file.name) !== 'text') mode = 'preview';
      opened++;
    }
    if (!opened && files.length) notice = '対応しているのは ' + acceptedExtensions.join('、') + ' です';
  }

  async function copySource() {
    try {
      await navigator.clipboard.writeText(active?.text ?? '');
      notice = '原文をコピーしました';
    } catch (error) {
      notice = `コピーできませんでした: ${String(error)}`;
    }
  }

  function closeDocument(id: string) {
    documents = documents.filter((doc) => doc.id !== id);
    if (activeId === id) activeId = documents.at(-1)?.id ?? '';
  }

  function selectDocument(id: string) {
    activeId = id;
    sidebarOpen = false;
  }

  function selectPalette(id: string) {
    selectedPaletteId = id;
    settingsOpen = false;
    try {
      localStorage.setItem('yomu-color-palette', id);
    } catch {
      // Apply the palette for this session even when storage is unavailable.
    }
  }

  function selectTableMode(mode: 'fit' | 'scroll') {
    tableMode = mode;
    try {
      localStorage.setItem('yomu-table-mode', mode);
    } catch {
      // Keep the selected table layout for this session when storage is unavailable.
    }
  }
</script>

<svelte:head><meta name="description" content="ローカル文書向け Markdown ビューア PoC" /></svelte:head>

<div class:sidebar-open={sidebarOpen} class="app-shell">
  <aside class="sidebar" aria-label="開いているファイル">
    <div class="sidebar-heading">
      <strong>Yomu</strong>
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
            <div><strong>設定</strong><small>配色と表の表示</small></div>
            <button class="palette-close" aria-label="閉じる" onclick={() => (settingsOpen = false)}>×</button>
          </div>
          <h2 class="settings-section-title">配色プリセット</h2>
          <div class="palette-options">
            {#each palettes as palette (palette.id)}
              <button
                class="palette-choice"
                class:selected={selectedPaletteId === palette.id}
                aria-pressed={selectedPaletteId === palette.id}
                onclick={() => selectPalette(palette.id)}
              >
                <span class="palette-name">{palette.name}</span>
                <span class="palette-swatches" aria-hidden="true">
                  {#each palette.swatches as swatch}
                    <span class="palette-swatch" style:background-color={swatch}></span>
                  {/each}
                </span>
                {#if selectedPaletteId === palette.id}<span class="palette-check" aria-hidden="true">✓</span>{/if}
              </button>
            {/each}
          </div>
          <h2 class="settings-section-title table-settings-title">表の表示</h2>
          <div class="table-mode-options" role="group" aria-label="表の表示方法">
            <button class:selected={tableMode === 'fit'} aria-pressed={tableMode === 'fit'} onclick={() => selectTableMode('fit')}>画面幅に収める</button>
            <button class:selected={tableMode === 'scroll'} aria-pressed={tableMode === 'scroll'} onclick={() => selectTableMode('scroll')}>表を横スクロール</button>
          </div>
        </section>
      {/if}
    </div>
    <button class="open-button" onclick={chooseFiles}>ファイルを開く</button>
    <input bind:this={fileInput} type="file" accept={acceptedExtensions.join(',')} multiple hidden onchange={(event) => openFiles(event.currentTarget.files)} />
    <nav class="file-list">
      {#each documents as doc (doc.id)}
        <div class:active={doc.id === activeId} class="file-row">
          <button class="file-name" onclick={() => selectDocument(doc.id)}>{doc.name}</button>
          <button class="close-button" aria-label="{doc.name} を閉じる" onclick={() => closeDocument(doc.id)}>×</button>
        </div>
      {/each}
    </nav>
  </aside>
  {#if sidebarOpen}<button class="sidebar-scrim" aria-label="メニューを閉じる" onclick={() => (sidebarOpen = false)}></button>{/if}

  <main class="workspace">
    <header class="toolbar">
      <button class="mobile-files" onclick={() => (sidebarOpen = !sidebarOpen)} aria-label={sidebarOpen ? 'ファイル一覧を閉じる' : 'ファイル一覧を開く'} aria-expanded={sidebarOpen}>☰</button>
      <strong class="document-title">{active?.name ?? '文書を開いてください'}</strong>
      <div class="toolbar-actions">
        <button onclick={copySource}>原文をコピー</button>
        <div class="segmented" aria-label="表示モード">
          <button class:selected={visibleMode === 'source'} onclick={() => (mode = 'source')}>Source</button>
          <button class:selected={visibleMode === 'preview'} disabled={kind === 'text'} onclick={() => (mode = 'preview')}>Preview</button>
        </div>
      </div>
    </header>
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
    {#if active}
      {#if visibleMode === 'source'}
        <textarea class="source-view" readonly value={active.text} aria-label="原文"></textarea>
      {:else if kind === 'csv'}
        <article class:tables-fit={tableMode === 'fit'} class="document-view markdown-body csv-view">
          {#if csvRows === null}
            <p role="status">CSV を表にできませんでした。Source で原文を確認できます。</p>
          {:else if csvRows.length === 0}
            <p>CSV にデータがありません。</p>
          {:else}
            <div class="table-scroll">
              <table aria-label="CSV プレビュー">
                <tbody>
                  {#each csvRows as row}
                    <tr>{#each row as cell}<td>{cell}</td>{/each}</tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </article>
      {:else}
        <article class:tables-fit={tableMode === 'fit'} class="document-view markdown-body">{@html rendered}</article>
      {/if}
    {:else}
      <div class="empty-state"><h1>文書を開く</h1><p>Markdown、テキスト、JSON、CSV ファイルを選択してください。</p><button class="open-button" onclick={chooseFiles}>ファイルを選ぶ</button></div>
    {/if}
  </main>
</div>
