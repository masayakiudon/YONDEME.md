# プラットフォーム互換性

2026-12-07 時点の調査メモ。コード実行による適合確認ではない。

| 環境 | 共通 UI | 実ファイル選択 | PWA ファイル関連付け | 状態 |
|---|---|---|---|---|
| Desktop Web | 可能 | `<input>` を基本、File System Access API は機能検出 | Chromium 系中心。ブラウザーとOS依存 | 文書調査のみ |
| Android Web/PWA | 可能 | `<input>` と共有/ファイル選択の挙動に依存 | 対応ブラウザー/インストール状態に依存 | 文書調査のみ |
| macOS Tauri | 可能 | Tauri プラグイン等で権限を設計 | 該当せず | 未検証 |
| Windows Tauri | 可能 | Tauri プラグイン等で権限を設計 | 該当せず | 未検証 |
| Android Tauri | 可能 | Content URI/SAF の実装・権限を別途検証 | 該当せず | 未検証 |
| iPadOS (Tauri iOS target) | 可能 | iOS document picker 等の検証が必要 | WebKit/PWA制約を確認 | 未検証 |

Tauri の公式モバイルターゲットは Android と iOS である。iPadOS は iOS アプリの実行先として検証し、デスクトップ機能と同等とは仮定しない。Tauri ビルドは Xcode/Rust ターゲット、Android Studio/SDK/NDK/JDK を要する。File Handling API は PWA manifest の `file_handlers` と `launchQueue` を使う限定的な機能で、ブラウザー互換性を個別確認する必要がある。

参考: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)、[MDN File Handling](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/file_handlers)、[MDN File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API)。

**確認済み:** 公式文書上の前提条件と API の制約。**未確認:** 当プロジェクトの実機・エミュレータ動作、具体的なファイルマネージャーとの連携。
