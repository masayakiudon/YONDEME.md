# Yomuの使い方

## インストール

[GitHub Releases](https://github.com/masayakiudon/Yomu-MarkdownViewer/releases/latest) から対応するファイルを入手します。

- **macOS**：Apple Silicon / Intel 共通 ZIP を展開します。Apple の公証は行っていません。
- **Windows**：x64 の未署名インストーラーです。SmartScreen が警告することがあります。
- **Android**：arm64 APK（Android 7.0 以降）をファイルアプリで開きます。提供元によってはアプリのインストール許可が必要です。0.9.5 からは上書きできます。初期 Preview 2 からは署名が異なるため、その版を削除する前に必要な下書きを保存してください。[Androidの補足](android-pwa-verification.md)
- **iPad／ブラウザ**：[Yomu Web](https://masayakiudon.github.io/yomu-web/) を開きます。対応ブラウザならホーム画面に追加でき、初回読み込み後はオフラインでも使えます。AndroidのWeb版は、アプリ内の「ファイルを開く」から文書を選びます。

## 表示と編集

UTF-8 の `.md` / `.markdown`、`.txt`、`.json`、`.csv`、`.tsv` を開けます。Markdown と表は Preview で表示し、Source で原文を編集できます。表示を切り替えても、同じ行・段落付近にとどまります。

- 歯車メニューで配色、表の横スクロール／画面幅に収める、Source の折り返し、Markdown の現在の見出し表示を設定できます。
- TXT の本文と CSV / TSV の既存セルは、設定から Preview での編集を許可できます。初期状態はオフです。行や列の追加、Markdown・JSON の Preview 編集には対応していません。セル内の改行入力は CSV のみです。
- Markdown の相対画像（PNG・JPEG・GIF・WebP）と相対リンクは元文書の場所を基準にします。リンク先の対応文書は別タブで開きます。Web 版では、対応ブラウザで元文書のフォルダへの読み取り許可が必要です。
- [脚注・注意枠・数式・図の書き方](markdown-preview.md) · [コード色分けの追加](syntax/README.md)

## 保存

**保存**は元ファイルを更新し、**名前をつけて保存**は別ファイルを作ります。未保存のタブには「●」が付きます。下書きと開いていたタブは端末内に復元されますが、ファイルへのアクセス権が元に戻らないときは開き直すか、別名で保存してください。

Web 版で直接書き込めない場合は「名前をつけて保存」でコピーをダウンロードできます。UTF-8 BOM と改行形式は保持します。改行形式が混在するファイルを編集して保存した場合は、最初の改行形式に統一します。

## 端末内での処理

文書・下書き・設定は端末内で処理し、配信サーバーに文書を送信しません。外部リンクを開いたり外部画像を表示したりすると、接続先と通信します。[環境ごとの制限](platform-compatibility.md)
