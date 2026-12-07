# Yomu

ローカル文書を軽快に読むためのクロスプラットフォーム Markdown ビューアです。現在は Phase 0 の技術検証用 PoC です。

Tauri のアプリ識別子は既存インストールとの互換性を保つため `local.markdownviewer` を維持しています。画面・配布上の正式名称は Yomu です。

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

Android 向け PWA の静的ファイルは `npm run build:pages` で GitHub Pages の project path (`/Yomu-MarkdownViewer/`) 向けに生成します。HTTPS で公開後、Android Chrome で URL を開き、メニューから「アプリをインストール」または「ホーム画面に追加」を選ぶと利用できます。現在は非公開配布を優先し、GitHub Pages は公開していません。

非公開の Android 配布用 APK (arm64-v8a、Android 7.0/API 24 以降) は `dist/Yomu-android-arm64-private-test.apk` です。APK を USB 等で端末へ移し、ファイルアプリから開いてインストールしてください。Android の設定で、そのファイルアプリに「不明なアプリのインストール」を許可する必要があります。インストール後は `.md` / `.markdown` をAndroidのファイルアプリから「Yomuで開く」操作で表示できます。

このAPKはローカル専用の新しいテスト鍵で署名しています。GitHub の Preview 2 に添付したAPKとは署名が異なるため、Preview 2 がインストール済みの場合は先にアンインストールしてからこのAPKを入れてください。アンインストールでアプリ内データは削除されますが、端末内のMarkdownファイルは削除されません。APKと署名鍵はGit管理対象外で、このAPKはGitHub Releaseには未掲載です。

Android のインストールと実機確認項目は [Android 配布・確認手順](docs/android-pwa-verification.md) を参照してください。

## PoC の範囲

複数の `.md` / `.markdown` / `.txt` / `.json` ファイルを読み取り専用で開き、Markdown の Source / Preview を切り替えます。プレビューは HTML を無効にした markdown-it の出力を DOMPurify でサニタイズします。Web/PWA と Tauri は同じ Svelte UI を使います。

Web/PWA ではファイル picker と PWA manifest の File Handling 宣言を用います。Android Chrome 向けに manifest icon を追加しました。macOS Chrome ではインストール、オフライン起動、picker からの読込、コピーを手動確認しました。Android 向け HTTPS サイトは未公開のため、端末上のインストール・ファイル選択は未検証です。OS の Open With に PWA が候補表示されますが、macOS の関連付け起動からファイルがアプリに渡ることは未確認です。Tauri macOS はネイティブ picker とテキスト読込を確認しました。詳細は [互換性メモ](docs/platform-compatibility.md) と [課題](issues.md) を参照してください。
