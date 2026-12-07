# Markdown Viewer

ローカル文書を軽快に読むためのクロスプラットフォーム Markdown ビューアです。現在は Phase 0 の技術検証用 PoC です。

## 開発環境

- Node.js LTS / npm
- ネイティブ版を試す場合: Rust、Tauri 2 のプラットフォーム別前提条件

## 起動・ビルド

```sh
npm install
npm run dev
npm run build
```

Tauri 開発版は `npm run tauri dev` で起動します。Android/iOS を含む各ターゲットの前提条件は [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) を参照してください。

## PoC の範囲

複数の `.md` / `.markdown` / `.txt` / `.json` ファイルを読み取り専用で開き、Markdown の Source / Preview を切り替えます。プレビューは HTML を無効にした markdown-it の出力を DOMPurify でサニタイズします。Web/PWA と Tauri は同じ Svelte UI を使います。

現時点でOSのファイル関連付け、Android Content URI、File Handling API、ファイルシステムハンドルの永続化は未実装です。
