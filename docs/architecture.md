# アーキテクチャ

## Phase 0 の構成

- `src/`: Svelte + TypeScript の共有 UI。画面は `App.svelte`、グローバルスタイルは `styles.css`。
- `src-tauri/`: Tauri 2 の薄い Rust ホスト。文書表示はフロントエンドで行う。
- Vite が Web/PWA と Tauri のフロントエンドをビルドする。PWA の Service Worker はアプリ資産用。
- `markdown-it` は raw HTML を無効化し、`DOMPurify` を最終境界として通す。

markdown-it の[安全性ガイド](https://github.com/markdown-it/markdown-it/blob/master/docs/safety.md)も参照し、raw HTML の既定無効を維持する。

## 次段階の境界

`src/platform/` にファイル選択・読取、クリップボード、外部リンク、永続設定などの能力を抽象化し、Web と Tauri のアダプターを分ける。OS 名による分岐より能力検出を優先する。Tauri の権限は必要最小限の capability とし、Markdown 表示層から Rust API を直接公開しない。

## 制約

PoC ではブラウザー標準の `<input type="file">` を使用するため、選択済み文書の権限・相対リソース・再読み込み後の保持は扱わない。Tauri は現状空のホスト枠で、ネイティブ機能の実証はまだ行っていない。
