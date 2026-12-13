# Yomu Web

**[ブラウザでYomuを開く](https://masayakiudon.github.io/yomu-web/)**

Web版 `{{VERSION}}`

Yomuは、端末にあるMarkdownやテキスト文書を軽快に読むためのビューアです。UTF-8のMarkdown・TXT・JSON・CSV・TSVに対応し、タブ、文書内検索、Sourceの編集が使えます。MarkdownのコードブロックはShell／Pythonなどを色分けできます。

## 使い方

1. 上のリンクを開き、左側の「ファイルを開く」から端末にある文書を選びます。
2. 読むときは「Preview」、原文を見たり書いたりするときは「Source」を使います。
3. 端末上の元ファイルを変更するのは、明示的に保存したときだけです。ブラウザによっては上書きできないため、その場合は「名前をつけて保存」で別ファイルとしてダウンロードします。

対応ブラウザではホーム画面などに追加でき、初回読み込み後はアプリ本体をオフラインでも開けます。Web版ではAndroidのファイルマネージャーから直接開かず、アプリ内の「ファイルを開く」を使います。相対画像・相対リンクは、対応ブラウザで元の文書が入っているフォルダを選んで読み取りを許可してください。外部画像の表示にはネット接続が必要です。

文書本文を配信サーバーへアップロードする機能はありません。下書きと設定はブラウザ内に保存されます。外部リンクや外部画像にアクセスすると、その配信元への通信は発生します。

## SystemVerilog／Verilog

[言語定義JSON](samples/verilog-systemverilog.yomu-syntax.json)をダウンロードし、設定の「言語定義（JSON）をインポート」から追加します。Markdownのコードフェンスは `sv`、`systemverilog`、`v`、`verilog` などが使えます。[元の文法のライセンス](samples/LICENSE-SystemVerilog.txt)

このリポジトリにはWeb版の配布用ファイルだけを置いています。[サードパーティライセンス](THIRD-PARTY-LICENSES.md)／[Workboxのライセンス](LICENSE-Workbox.txt)
