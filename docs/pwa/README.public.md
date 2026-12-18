# YONDEME.md Web

**[ブラウザで YONDEME.md を開く](https://masayakiudon.github.io/yomu-web/)** · Web 版 `{{VERSION}}`

旧称は Yomu です。公開URLは従来どおりです。

Markdown・TXT・JSON・CSV・TSV を読むための Web アプリです。**ファイルを開く**で端末の文書を選び、**Preview** で読むか **Source** で編集します。対応ブラウザでは、ホーム画面への追加と、初回読み込み後のオフライン利用ができます。

保存ボタン横の **ⓘ** でファイル情報を確認できます。タッチ操作では、Preview の先頭を下に引っぱると文書を再読み込みできます。未保存の変更は上書きしません。

**試験的な翻訳（初期設定ではオフ）**：対応ブラウザで、設定 → **試験的な機能** → **翻訳機能を有効化する** にチェックを入れると、英語から日本語への翻訳ボタンが現れます。初回はモデルの取得に通信が必要です。訳文は Preview にだけ表示し、原文は変更しません。 ブラウザーの「ページを翻訳」とは別機能です。Android版 Edge では、この端末内翻訳は動作確認されていません。

> [!NOTE]
> 文書はブラウザ内で処理します。上書きできないブラウザでは、**名前をつけて保存**からコピーをダウンロードできます。

- [使い方](https://github.com/masayakiudon/YONDEME.md/blob/main/docs/user-guide.md) · [Markdown の記法とサンプル](https://github.com/masayakiudon/YONDEME.md/blob/main/docs/markdown-preview.md)
- [好きな言語の色分けを追加する](https://github.com/masayakiudon/YONDEME.md/blob/main/docs/syntax/README.md)（[SystemVerilog の定義例](samples/verilog-systemverilog.yomu-syntax.json)）
- [ソースコード](https://github.com/masayakiudon/YONDEME.md) · [ネイティブ版](https://github.com/masayakiudon/YONDEME.md/releases/latest) · [ライセンス](THIRD-PARTY-LICENSES.md) / [Workbox](LICENSE-Workbox.txt) / [定義例](samples/LICENSE-SystemVerilog.txt)
