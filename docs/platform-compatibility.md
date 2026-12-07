# プラットフォーム互換性

2026-12-07 時点。macOS 上での今回の実測と、未実施環境を区別して記録する。

| 環境 | 共通 UI | 実ファイル選択 | PWA ファイル関連付け | 状態 |
|---|---|---|---|---|
| Desktop Web | 可能 | `<input type=file>` で開くことを Chrome で確認 | インストール PWA が Finder の「このアプリケーションで開く」に表示。起動時のファイル受け渡しは未確認 | picker 実測、関連付け部分確認 |
| macOS Chrome PWA | 可能 | `<input>` で README を開き、オフラインでも動作 | manifest に `file_handlers`、アプリに `launchQueue` consumer を実装。Finder からの引き渡しは未確認 | インストール・オフライン・選択・コピー確認 |
| Android Web/PWA | 可能 | `<input>` と共有/ファイル選択の挙動に依存 | 対応ブラウザー/インストール状態に依存 | 未検証 |
| macOS Tauri | 可能 | dialog + fs plugin で選択・テキスト読込を確認 | 該当せず | release app 起動、README 読込・コピー確認 |
| Windows Tauri | 可能 | Tauri プラグイン等で権限を設計 | 該当せず | 未検証 |
| Android Tauri | 可能 | Content URI/SAF の実装・権限を別途検証 | 該当せず | 未検証 |
| iPadOS (Tauri iOS target) | 可能 | iOS document picker 等の検証が必要 | WebKit/PWA制約を確認 | 未検証 |

Tauri の公式モバイルターゲットは Android と iOS である。iPadOS は iOS アプリの実行先として検証し、デスクトップ機能と同等とは仮定しない。Tauri ビルドは Xcode/Rust ターゲット、Android Studio/SDK/NDK/JDK を要する。File Handling API は PWA manifest の `file_handlers` と `launchQueue` を使う限定的な機能で、ブラウザー互換性を個別確認する必要がある。

参考: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)、[Tauri dialog](https://v2.tauri.app/plugin/dialog/)、[Tauri file system](https://v2.tauri.app/plugin/file-system/)、[MDN File Handling](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/file_handlers)、[MDN File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API)。

**確認済み:** Chrome/macOS での PWA インストール、オフライン起動、ファイル picker、コピー。Tauri macOS でのネイティブ picker、README 読込、コピー。Finder の Open With に PWA が候補表示されること。**未確認:** PWA の Open With 起動からファイルが `launchQueue` に届くこと、Android/iOS/Windows、各種モバイルファイルマネージャーとの連携、相対画像の表示。
