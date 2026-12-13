# Yomu

ローカル文書を軽快に読むためのクロスプラットフォーム Markdown ビューアです。Markdown、テキスト、JSON、CSV、TSV の表示、検索、原文の編集に対応しています。

Tauri のアプリ識別子は既存インストールとの互換性を保つため `local.markdownviewer` を維持しています。画面・配布上の正式名称は Yomu です。

## ダウンロード

[GitHub Releases](https://github.com/masayakiudon/Yomu-MarkdownViewer/releases) から macOS・Windows・Android 版を入手できます。iPadでは、以下のWeb版をホーム画面に追加して使えます。

- **macOS**：Apple Silicon / Intel 共通。ZIPを展開して使用します。Appleの公証は行っていません。
- **Windows**：x64用の未署名インストーラーです。
- **Android**：arm64用APKです。0.9.5と同じ署名で上書き更新できます。初期の Preview 2 とは署名が異なります。

## Web版（PWA）

[ブラウザでYomuを開く](https://masayakiudon.github.io/yomu-web/)

アプリの「ファイルを開く」から端末上の文書を選びます。文書はブラウザ内で処理し、配信サーバーにはアップロードしません。対応ブラウザではホーム画面への追加や、初回読み込み後のオフライン起動ができます。ただし、外部画像などのオンライン資産は別です。保存や相対ファイルの読み込みはブラウザの権限に依存します。

## 開発環境

- Node.js LTS / npm
- ネイティブ版を試す場合: Rust、Tauri 2 のプラットフォーム別前提条件

## 起動・ビルド

```sh
npm ci
npm run dev
npm run build
npm run build:pwa
```

Tauri 開発版は `npm run tauri dev` で起動します。Android/iOS を含む各ターゲットの前提条件は [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) を参照してください。

アプリアイコンの原本は `docs/images/yomu-icon.svg` です。変更後に `node scripts/update-icons.mjs` を実行すると、Web/PWA と各 OS 向けの素材を再生成できます。

ビルド成果物は `dist/` の下に用途別に出力します。

- `npm run build`: 通常のWeb版を `dist/web/` に生成します。
- `npm run build:pwa`: ドメイン直下に配信するPWAを `dist/pwa/root/` に生成します。
- `npm run build:pages`: GitHub Pagesの公開用リポジトリのパス（既定は `/yomu-web/`、`YOMU_PAGES_REPOSITORY` で変更可）向けに `dist/pwa/pages/` を生成します。
- `npm run build:android:arm64`: arm64 APKをビルドして `dist/android/arm64/` に署名済みAPKを生成します。ローカルテスト署名鍵が必要です。
- macOS Apple Silicon 向けアプリは `dist/macos/apple-silicon/` に出力します。Windows、Intel Mac、iOS 向けは対応ビルド環境で生成後、それぞれ `dist/windows/`、`dist/macos/intel/`、`dist/ios/` にまとめます。

アプリのバージョンは `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、各 lockfile で揃えます。0.x の開発中は、新機能や新しい開発ステップで minor を上げ、patch を 0 に戻します（例: 0.3.0 → 0.4.0）。既存機能へのフィードバック対応・不具合修正だけなら patch を上げます（例: 0.4.0 → 0.4.1）。Android APKの版数付きファイル名は `package.json` のバージョンから生成します。

### 表示設定

プレビューの `#` / `##` 見出しには薄い区切り線を表示します。左ペイン上部の歯車ボタンから赤系（初期設定）、青系、緑系、無彩色、橙系の配色と、Markdown 表を画面幅に収めるか横スクロールするかを選べます。選択はブラウザーまたはアプリ内に保存されます。

Androidの「ファイルを開く」とPWAのファイル picker / ファイル関連付けでは、実際のファイル名を左ペインのタブに表示します。モバイルで左ペインを閉じるには、ペイン内の ×、画面外の暗い部分、または上部の一覧ボタンを使います。

現在 `npm run build:pwa` と `npm run build:pages` はHTTPS配信後にAndroid Chromeで開き、メニューの「アプリをインストール」または「ホーム画面に追加」で利用できます。PWAをAndroidファイルアプリから `.md` に関連付ける機能は使えないため、アプリ内の「ファイルを開く」から選択してください。公開先はGitHub Pagesです。開発リポジトリとは別に、PWAの静的成果物だけを配布します。

### PWAをLAN内で確認する

画面やファイル選択を試すだけなら、MacとAndroid端末を同じWi-Fiに接続して、次のコマンドでPWAの本番ビルドをHTTP配信できます。

```sh
npm run build:pwa
npm run preview:pwa -- --host 0.0.0.0 --port 4173
```

Android Chromeで `http://<MacのLAN内IPアドレス>:4173` を開きます。MacのIPアドレスは「システム設定」→「Wi-Fi」→「詳細」→「TCP/IP」で確認できます。確認を終えたらサーバーを起動したターミナルで `Ctrl+C` を押して停止します。

LANのHTTPプレビューが白画面になる場合は、最新コードで `npm run build:pwa` を実行してからプレビューサーバーを再起動してください。

LAN内の通常のHTTPアドレスではPWAのインストールやService Workerによるオフライン動作は確認できません。Chromeで「インストールできません」と表示されるのはこのためです。これらも試すには、端末が信頼する証明書を使ったHTTPS配信が必要です（`localhost` は開発用の例外ですが、別端末からMacのIPアドレスへ接続する場合は該当しません）。

Android向けAPK (arm64-v8a、Android 7.0/API 24以降) は `dist/android/arm64/Yomu-android-arm64-private-test_v<version>.apk` です。`npm run build:android:arm64` はこのバージョン付きファイルと、従来名の `Yomu-android-arm64-private-test.apk` の両方を生成します。APKをUSB等で端末へ移し、ファイルアプリから開いてインストールしてください。Androidの設定で、そのファイルアプリに「不明なアプリのインストール」を許可する必要があります。APKとローカル署名鍵はGit管理対象外です。GitHub Releasesには配布用APKのみを添付し、署名鍵は公開しません。GitHub Preview 2に添付した旧APKとは署名鍵が異なるため、旧APKを使っている場合は先にYomuをアンインストールしてから入れてください。

Android ではアプリ内の「ファイルを開く」から CSV / TSV を選べます。ファイルアプリから開けるかは、ファイルアプリが渡す MIME タイプや URI によって異なります。

Android のインストールと実機確認項目は [Android 配布・確認手順](docs/android-pwa-verification.md) を参照してください。

## 原文の編集と保存

- **Source** で UTF-8 の原文を編集します。未保存のファイルには左ペインに「●」を表示します。開いているタブと未保存の下書きは端末内のアプリ領域に復元用として保持し、元ファイルは明示的に保存するまで変更しません。復元後に元ファイルへのアクセスが失われている場合は、同じファイルを開き直すか別名保存してください。
- **Preview** では、設定で許可した場合にだけ TXT の本文や CSV / TSV の既存セルを編集できます。すべて初期状態はオフです。Markdown と JSON の項目は設定のみで、プレビューでは編集できません。
- 表の列幅は編集中は変えず、画面内に収まる入力欄を表示します。✓ は下書きに反映する操作で、ファイルの保存ではありません。セル内改行は CSV のみ入力でき、TSV にある既存の複数行セルは勝手に変換しません。今回、行や列の挿入・削除には対応しません。
- 右上のフロッピーアイコンから **保存**（元ファイル）または **名前をつけて保存**（別のファイル）を選びます。Android ではアプリ内の「ファイルを開く」から開くと、提供元の許可があれば上書きできます。共有などで読み取り権限しかない場合は「名前をつけて保存」を使ってください。
- Web/PWA はブラウザーがファイルの書き込みに対応する場合に直接保存できます。それ以外は「名前をつけて保存」でコピーをダウンロードします。アプリを終了する前に必要な編集を保存してください。
- UTF-8 BOM と通常の改行形式を保持します。複数の改行形式が混在するファイルを編集して保存すると、先頭の改行形式に統一します。

## iPad 開発版

iPad 対応の Xcode プロジェクトは `src-tauri/gen/apple/` にあります。iOS SDK、Rust の `aarch64-apple-ios` ターゲット、XcodeGen、CocoaPods と開発署名を準備した環境で、`npm run tauri ios build -- --target aarch64 --archive-only --export-method debugging` を実行します。署名チームは自身の Xcode 環境から指定し、署名情報やビルド結果は Git に含めません。署名済みアプリを開発モードの iPad にインストールするには、Xcode または `xcrun devicectl device install app` を使えます。

## 対応形式とプレビュー

複数の `.md` / `.markdown` / `.txt` / `.json` / `.csv` / `.tsv` ファイルを開けます。原文は Source で編集できます。Markdown、CSV、TSV は Source / Preview を切り替えられます。UTF-8 の CSV / TSV は「ファイルを開く」から選ぶと表で表示し、先頭行もデータとして扱います。どの形式も共通の表表示で、横スクロール時は画面幅の3倍まで、画面幅に収めるときはプレビュー幅に合わせます。Markdown プレビューは HTML を無効にした markdown-it の出力を DOMPurify でサニタイズします。Web/PWA と Tauri は同じ Svelte UI を使います。

[Markdownの拡張記法](docs/markdown-preview.md)として、脚注、GitHub形式の注意枠、LaTeX数式、Mermaid、WaveDrom、Vega-Liteの一部を表示できます。数式や図は端末内で描画します。

Markdownの相対画像（PNG／JPEG／GIF／WebP）は、元の文書が入っているフォルダを基準に表示します。Web版では、対応ブラウザで「相対画像のフォルダを選ぶ」からフォルダの読み取りを許可してください。

Sourceの「右端で折り返す」は設定で切り替えられます。Markdownプレビューではポインターをリンクに重ねるとリンク先が表示されます。相対リンクの対応文書は別タブで開きます（Web版は対応ブラウザでリンク元フォルダの選択が必要です）。

Source / Preview を切り替えると、対応する行・段落付近に表示位置を保ちます。虫眼鏡、または Cmd/Ctrl+F で現在の表示を検索し、前後の一致に移動できます。Preview では表示文字、Source では原文が検索対象です。

設定の「Markdownの見出し」で「現在の見出しを表示」をオンにすると、Markdown Preview 上部に現在の章や節が1行で表示されます。表示する深さは H1〜H6 から選択でき、初期値は H2 までです。オン／オフと深さは端末に保持されます。

配色プリセットは設定のプルダウンから選べます。選んだ配色は端末に保持されます。

左ペインの「新規作成」で空のMarkdown下書きを開きます。ファイル名横の鉛筆で拡張子を含む名前を確定すると、対応する表示形式が切り替わります。最初の保存では保存先を指定します。

### 好きな言語のシンタックスハイライトを追加する

MarkdownのコードブロックはShell・Pythonに標準対応しています。それ以外の言語や独自の記法も、**自作の言語定義JSON**を用意して、設定の「言語定義（JSON）をインポート」から追加できます。コードブロックで使う言語名・別名のほか、キーワード、型、コメントや文字列の区切りなどを定義できます。

[JSONの書式と設定方法](docs/syntax/README.md)（サンプル：[SystemVerilog／Verilog](docs/syntax/verilog-systemverilog.yomu-syntax.json)）。

Web/PWA ではファイル picker と PWA manifest の File Handling 宣言を用います。Android Chrome 向けに manifest icon を追加しました。macOS Chrome ではインストール、オフライン起動、picker からの読込、コピーを手動確認しました。公開URL経由のAndroid実機インストール・ファイル選択は未検証です。OS の Open With に PWA が候補表示されますが、macOS の関連付け起動からファイルがアプリに渡ることは未確認です。Tauri macOS はネイティブ picker とテキスト読込を確認しました。詳細は [互換性メモ](docs/platform-compatibility.md) と [課題](issues.md) を参照してください。

## PWAの公開手順

1. `npm ci` と `npm test` を実行します。
2. `npm run build:pages` の後に `node scripts/stage-pages.mjs` を実行します。
3. `dist/pwa/publish/` の公開物を点検し、公開専用リポジトリの `main` のルートに反映します。開発リポジトリ、Git履歴、署名鍵、ネイティブの配布物はコピーしません。
4. GitHub Pages で `main` の `/(root)` を公開元にします。HTTPSでチャンクとサービスワーカーを読み込めることを確認します。
