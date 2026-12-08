# Issues

## P0-001: 開発ツールチェーンの再現性

- **状態:** 部分解決
- **証拠:** Node.js v26.14.0 と Rust stable v1.100.1 を `/private/tmp/markdown-viewer-toolchain` に一時配置し、依存復元、Web build、macOS Tauri app build と手動起動を確認した。システム PATH や既存ツールは変更していない。
- **影響:** 検証は一時ツールチェーンに依存し、クリーン環境での再現手順はまだ整備していない。Tauri build の DMG bundle phase は完了せず停止したが、`.app` は生成・起動できた。
- **次の手順:** プロジェクトの開発環境セットアップ手順を別途定め、クリーンな環境で追試する。

## P0-002: PWA ファイル関連付けからの起動受け渡し

- **状態:** 部分解決
- **証拠:** macOS Chrome で PWA インストール、オフライン起動、`<input type="file">` による README 読込、クリップボードコピーを確認。Finder の Open With に PWA が表示されたが、選択後にファイルが PWA へ渡ったことは確認できなかった。`file_handlers` と `launchQueue` consumer は実装済み。
- **影響:** OS からのファイル関連付け起動、および相対画像解決は未確認。ブラウザー/OSにより File Handling 対応が異なる。
- **次の手順:** 対象 Chrome/macOS のインストール手順と登録状態を確認し、Open With 起動時に consumer が受け取るファイルを検証する。Safari/WebKit と Android も別途確認する。

## P0-003: npm 依存監査で moderate advisory が残る

- **状態:** 未解決
- **証拠:** `npm audit` が Workbox build 依存経由の glob/minimatch に moderate 4件を報告。現行の許容範囲で修正する npm update はなく、force によるメジャー変更は採用していない。
- **影響:** PWA build toolchain の開発時依存に脆弱性アドバイザリが残る。アプリの runtime dependencies ではない。
- **次の手順:** Workbox/vite-plugin-pwa の修正版公開後に lockfile を更新し、audit を再確認する。メジャー上書きは互換性を検証してから判断する。

## P0-004: Android PWA の HTTPS 配布先がない

- **状態:** PWA 配布は未解決。APK による非公開配布手段を追加。
- **証拠:** Android Chrome 向け 192/512px manifest icons と GitHub Pages project path 対応 build (`npm run build:pages`) を追加し、build と出力 manifest を確認した。Service Worker が2つの PNG アイコンを含む8ファイルを precache することも確認した。Pages API は 404 (未設定)、リポジトリは private。代替として arm64-v8a release APK を生成し、ローカルテスト鍵で署名、署名検証、Android API 37 エミュレーターへのインストールと起動を確認した。初回に System UI の応答警告が出たが、Wait を選択すると消え、アプリ画面が操作可能になった。
- **影響:** Chrome からのインストール URL はなく、Android 実機でのファイル選択など未検証。ローカル APK はこの作業環境内での受け渡しに限る。
- **補足:** LAN の HTTP IP アドレスからページを表示できても、PWA のインストール条件を満たさない。HTTPS または端末自身の `localhost` / loopback が必要で、別端末から Mac の LAN IP にアクセスする場合は信頼済み HTTPS を使う。
- **公開上の注意:** private repository の GitHub Pages は既定でインターネット公開。非公開 Pages には GitHub Enterprise Cloud が必要。
- **次の手順:** Android 実機で APK のインストール、ファイル picker、読み込み、コピーを確認する。PWA を使う場合は非公開 HTTPS ホスティング先が別途必要。

## P0-005: Android toolbar がステータスバーに重なる

- **状態:** コード修正済み。署名済みAPKを生成済み。端末上の表示確認待ち。
- **証拠:** Android `MainActivity` は edge-to-edge 表示を有効にしているが、WebView 自身のpaddingではHTMLコンテンツの位置が変わらないことが実機フィードバックで分かった。`WindowInsetsCompat` listener の適用先をAndroid content rootに変更した。arm64 APKは同じローカルテスト鍵で再署名・検証済み。旧テスト署名鍵のパスワードが取得できなかったためPreview 2とは別の証明書を使用しており、Preview 2からの上書き更新はできない。
- **影響:** 修正版を実機で確認するまでは、端末ごとのタップ可能領域とカメラ切り欠きへの対応を確認できていない。
- **次の手順:** Preview 2 が入っていればアンインストール後、`dist/android/arm64/Yomu-android-arm64-private-test.apk` をインストールし、時刻・カメラ切り欠きを避けてファイル名とメニューボタンが操作できることを確認する。

## P0-006: LAN HTTP preview が白画面になる

- **状態:** コード修正済み。LAN端末での再確認待ち。
- **証拠:** 文書IDを初期化時に `crypto.randomUUID()` で生成していた。このAPIはセキュアコンテキスト専用で、localhostでは利用できてもLAN IPのHTTPでは利用できず、Svelteの初期化時に例外となり画面全体が描画されない。IDはアプリのメモリー内だけで使うため、連番に変更した。
- **影響:** 修正版のPWA buildを再生成するまでは、既存の配信物で白画面が続く。
- **次の手順:** 最新コードで `npm run build:pwa` を実行してpreview serverを再起動し、Android ChromeからLAN IPのURLを開く。UIとファイル選択を確認する。HTTPSなしではPWA installとService Workerのオフライン動作は引き続き検証できない。

## P0-007: Android アプリ内 picker から文書を開けない

- **状態:** コード修正済み。修正版APKの実機確認待ち。
- **証拠:** Tauri Android dialog の選択結果は `content://` URI で、Android は拡張子フィルターに対応しない。従来の実装はURIの末尾をファイル名として拡張子判定していたため、プロバイダーが不透明な文書IDを返す場合、読み込み後に文書を一覧へ追加せず破棄していた。Androidではpickerフィルターを外し、ContentResolverから `DISPLAY_NAME` を取得するネイティブ処理を加えた。URIから名前を得られない場合はMarkdown fallbackとし、複数選択時の部分読込エラーも表示する。
- **影響:** 実機上で DocumentsUI / 各ファイルプロバイダーからの選択を再確認するまで、修正の完了は未確定。
- **次の手順:** 修正版APKをインストールし、端末のDownloadsおよびDocumentsから `.md` / `.markdown` / `.txt` / `.json` を各1件選んで表示を確認する。
