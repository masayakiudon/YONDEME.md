# プラットフォーム互換性

## 端末内翻訳（試験的な機能）

初期設定ではオフです。設定の「試験的な機能」で有効にした場合に翻訳ボタンが表示されます。利用前に訳文の精度をご確認ください。

| 環境 | 翻訳エンジン・条件 |
|---|---|
| Android アプリ | Google ML Kit。日本語モデルを初回にダウンロード。 |
| Mac／iPad アプリ | Apple Translation。翻訳には macOS 15／iPadOS 18 以降と英語・日本語の言語モデルが必要。 |
| Windows アプリ | オフラインの ONNX 翻訳モデル。初回に約253 MBをダウンロードし、同じアプリ内で再利用。 |
| Web／PWA | 対応ブラウザの Translator API。モデルはブラウザが管理。APIや言語ペアがない場合は非対応の案内を表示。 |

翻訳対象は Markdown／TXT の英語本文。翻訳結果は Preview にだけ出し、クラウド翻訳へ自動で切り替えることはありません。

## 初期の互換性確認（参考）

2026-12-07 時点。macOS 上での今回の実測と、未実施環境を区別して記録する。

| 環境 | 共通 UI | 実ファイル選択 | PWA ファイル関連付け | 状態 |
|---|---|---|---|---|
| Desktop Web | 可能 | `<input type=file>` で開くことを Chrome で確認 | インストール PWA が Finder の「このアプリケーションで開く」に表示。起動時のファイル受け渡しは未確認 | picker 実測、関連付け部分確認 |
| macOS Chrome PWA | 可能 | `<input>` で README を開き、オフラインでも動作 | manifest に `file_handlers`、アプリに `launchQueue` consumer を実装。Finder からの引き渡しは未確認 | インストール・オフライン・選択・コピー確認 |
| Android Web/PWA (Yomu) | 可能 | `<input type=file>` を使用 | installability 用アイコンと GitHub Pages path 対応 build を追加 | build のみ確認。HTTPS 配布 URL がなく端末未検証 |
| macOS Tauri | 可能 | dialog + fs plugin で選択・テキスト読込を確認 | 該当せず | release app 起動、README 読込・コピー確認 |
| Windows Tauri | 可能 | Tauri プラグイン等で権限を設計 | 該当せず | 未検証 |
| Android Tauri | 可能 | ファイル picker と Content URI 読み込みを実装 | `.md` / `.markdown` VIEW intent、cold/warm start の受け渡しを確認 | API 37 エミュレーターで resolver と content URI を確認。端末のファイルアプリ実画面と実機は未確認 |
| iPadOS (Tauri iOS target) | 可能 | iOS document picker 等の検証が必要 | WebKit/PWA制約を確認 | 未検証 |

Tauri の公式モバイルターゲットは Android と iOS である。iPadOS は iOS アプリの実行先として検証し、デスクトップ機能と同等とは仮定しない。Tauri ビルドは Xcode/Rust ターゲット、Android Studio/SDK/NDK/JDK を要する。File Handling API は PWA manifest の `file_handlers` と `launchQueue` を使う限定的な機能で、ブラウザー互換性を個別確認する必要がある。

参考: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)、[Tauri dialog](https://v2.tauri.app/plugin/dialog/)、[Tauri file system](https://v2.tauri.app/plugin/file-system/)、[MDN File Handling](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/file_handlers)、[MDN File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API)。

**確認済み:** Chrome/macOS での PWA インストール、オフライン起動、ファイル picker、コピー。Tauri macOS でのネイティブ picker、README 読込、コピー。Finder の Open With に PWA が候補表示されること。Android PWA の production build と manifest に 192/512px icon、Pages path の start URL/scope が含まれること。Android Tauri で `.md` / `.markdown` の VIEW Intent 解決、cold/warm start で content URI の読込・表示。**未確認:** PWA の Open With 起動からファイルが `launchQueue` に届くこと、Android実機とファイルアプリ画面からの操作、Android Chrome 実機上の install/file picker、iOS/Windows、相対画像の表示。
