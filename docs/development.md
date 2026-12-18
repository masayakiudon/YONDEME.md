# 開発・ビルド・公開

Node.js LTS と npm が必要です。ネイティブ版には Rust と [Tauri 2 の前提条件](https://v2.tauri.app/start/prerequisites/) も必要です。

```bash
npm ci
npm test
npm run dev
```

ネイティブ開発版は `npm run tauri dev` で起動します。既存インストールとの互換性のため、アプリ識別子 `local.markdownviewer` は維持します。表示名は YONDEME.md ですが、既存の上書き更新を保つため、バンドルやインストーラーの内部名には Yomu を使用します。

## ビルド

| 用途 | コマンド | 出力 |
| --- | --- | --- |
| Web | `npm run build` | `dist/web/` |
| ドメイン直下の PWA | `npm run build:pwa` | `dist/pwa/root/` |
| GitHub Pages | `npm run build:pages` | `dist/pwa/pages/` |
| Android arm64 | `npm run build:android:arm64` | `dist/android/arm64/` |

Android APK の生成にはローカル署名鍵が必要です。APK、署名鍵、開発用の端末や署名情報は Git に入れません。Windows x64 はリポジトリの「Build Windows x64」ワークフローでもビルドできます。macOS 共通版は `npm run tauri build -- --target universal-apple-darwin --bundles app,dmg` で生成できます。配布する DMG には `Yomu.app` と `Applications` へのリンクを入れ、アプリをドラッグしてインストールできることを確認します。

iPad 開発版には iOS SDK、Rust の `aarch64-apple-ios`、XcodeGen、CocoaPods が必要です。署名チームを設定してから、`npm run tauri ios build -- --target aarch64 --archive-only --export-method debugging` で作成します。開発モードの端末へは Xcode または `xcrun devicectl device install app` で入れられます。

バージョンは `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、各ロックファイルで揃えます。アイコン原本は [yomu-icon.svg](images/yomu-icon.svg) です。各端末向け素材は `node scripts/update-icons.mjs` で再生成します。

### 出力の置き場所

- `dist/` 直下は `android/`、`macos/`、`ios/`、`windows/`、`pwa/`、`web/` に分けます。
- 配布物は対象環境に置きます。例：`dist/macos/universal/1.0.0/`、`dist/ios/device/0.9.2/`、`dist/windows/x64/1.0.1/`。Android・Web・PWAの既定出力パスは上表のとおりです。
- 検証用ログ・一時ファイル・リリース作業コピーは Git 対象外の `.build/` に置き、`dist/` には混ぜません。

## PWAを試す

同じ LAN にある端末から画面やファイル選択を試せます。

```bash
npm run build:pwa
npm run preview:pwa -- --host 0.0.0.0 --port 4173
```

端末で `http://<開発機のLAN内IP>:4173` を開きます。この HTTP プレビューではインストールとオフライン表示は確認できません。公開 HTTPS URL、信頼済みのローカル HTTPS、または同一端末の `localhost` で確認します。

## GitHub Pagesに公開する

Web版だけのパッチを公開する場合は、ネイティブ版のバージョンは変更せず、ビルドと公開物ステージングの両方に `VITE_YONDEME_WEB_VERSION` を同じ値で渡します。1.5.1 の再現には `VITE_YONDEME_WEB_VERSION=1.5.1` を使います。

1. `npm ci`、`npm test`、`npm run build:pages` を実行します。公開パスは既定で `/yomu-web/`、変更する場合は `YOMU_PAGES_REPOSITORY` を指定します。
2. `node scripts/stage-pages.mjs` で `dist/pwa/publish/` を作り、内容を確認します。
3. 生成した公開物だけを [公開専用リポジトリ](https://github.com/masayakiudon/yomu-web) の `main` / ルートに反映します。開発リポジトリの履歴や署名鍵は含めません。
4. 公開 HTTPS URL で本体の起動、ファイル読み込み、オフライン再起動を確認します。
