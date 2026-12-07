# Issues

## P0-001: 開発環境でビルドを検証できない

- **状態:** 未解決
- **証拠:** `node`、`npm`、`cargo`、`rustc` が PATH 上に存在しない。
- **影響:** Web/PWA と Tauri の依存復元・ビルド、および動作確認ができていない。
- **次の手順:** Node.js LTS と Rust を利用可能にし、README の手順で Web build と desktop Tauri build を実行する。Android/iOS は別途 SDK/Xcode 条件を整えて検証する。

## P0-002: ブラウザー/PWA のファイル機能差を実測していない

- **状態:** 未解決
- **証拠:** 現 PoC は `<input type="file">` のみ。File Handling API と File System Access API の実装はない。
- **影響:** PWA の起動回数や既存ファイルの再オープン、相対画像解決が未評価。
- **次の手順:** Chromium 系と Safari/WebKit の対象環境で File Handling、picker、offline 起動を調べ、操作手順と代替策を記録する。
