# Yomu Web

**[ブラウザでYomuを開く](https://masayakiudon.github.io/yomu-web/)**

Web版 `{{VERSION}}`

Yomuは、端末にあるMarkdownやテキスト文書を軽快に読むためのビューアです。UTF-8のMarkdown・TXT・JSON・CSV・TSVに対応し、タブ、文書内検索、Sourceの編集が使えます。MarkdownのコードブロックはShell・Pythonに標準対応し、ほかの言語の色分けも自分で追加できます。

MarkdownのPreviewで脚注・注意枠・LaTeX数式・図を表示できます。[対応記法とサンプル](https://github.com/masayakiudon/Yomu-MarkdownViewer/blob/main/docs/markdown-preview.md)

## 使い方

1. 上のリンクを開き、左側の「ファイルを開く」から端末にある文書を選びます。
2. 読むときは「Preview」、原文を見たり書いたりするときは「Source」を使います。
3. 端末上の元ファイルを変更するのは、明示的に保存したときだけです。ブラウザによっては上書きできないため、その場合は「名前をつけて保存」で別ファイルとしてダウンロードします。

対応ブラウザではホーム画面などに追加でき、初回読み込み後はアプリ本体をオフラインでも開けます。Web版ではAndroidのファイルマネージャーから直接開かず、アプリ内の「ファイルを開く」を使います。相対画像・相対リンクは、対応ブラウザで元の文書が入っているフォルダを選んで読み取りを許可してください。外部画像の表示にはネット接続が必要です。

文書本文を配信サーバーへアップロードする機能はありません。下書きと設定はブラウザ内に保存されます。外部リンクや外部画像にアクセスすると、その配信元への通信は発生します。

## 好きな言語のシンタックスハイライトを追加する

設定の「言語定義（JSON）をインポート」から、自作のJSONでコードブロックの色分けを追加できます。言語名・別名、キーワード、型、コメントや文字列の区切りなどを指定し、Markdownのコードフェンスにその言語名を書いて使います。

[JSONの書式と設定方法](https://github.com/masayakiudon/Yomu-MarkdownViewer/blob/main/docs/syntax/README.md)（サンプル：[SystemVerilog／Verilogの言語定義](samples/verilog-systemverilog.yomu-syntax.json)）

このリポジトリにはWeb版の配布用ファイルだけを置いています。[サードパーティライセンス](THIRD-PARTY-LICENSES.md)／[Workboxのライセンス](LICENSE-Workbox.txt)／[サンプル定義のライセンス](samples/LICENSE-SystemVerilog.txt)
