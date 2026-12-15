# YONDEME.md

旧称は Yomu です。

端末にある文書を、軽快に読むための Markdown ビューアです。Markdown・TXT・JSON・CSV・TSV を開けます。

**[ブラウザで開く](https://masayakiudon.github.io/yomu-web/) · [アプリをダウンロード](https://github.com/masayakiudon/Yomu-MarkdownViewer/releases/latest)**

| 端末 | 使い方 |
| --- | --- |
| macOS | Apple Silicon / Intel 共通の ZIP |
| Windows | x64 インストーラー |
| Android | arm64 APK、または Web 版 |
| iPad | Web 版をホーム画面に追加 |

インストール前の注意やブラウザごとの違いは [使い方ガイド](docs/user-guide.md#インストール) を参照してください。

## 使い方

1. **ファイルを開く**で端末上の文書を選びます。空の文書は**新規作成**から作れます。
2. **Preview** で読み、**Source** で原文を編集します。虫眼鏡、または `Cmd/Ctrl + F` で文書内を検索できます。
3. 変更を反映するには**保存**、コピーを残すには**名前をつけて保存**を選びます。

> [!NOTE]
> 下書きは端末に残りますが、元のファイルを書き換えるのは、明示的に保存したときだけです。

## Markdownでできること

- 横にスクロールできる表、脚注カード、注意枠、LaTeX 数式、Mermaid・WaveDrom・Vega-Lite の図。[対応記法とサンプル](docs/markdown-preview.md)
- Shell・Python・JSON のコード色分け。単体の JSON ファイルも Preview で色分けします。ほかの言語や独自の記法も、[言語定義 JSON](docs/syntax/README.md) をインポートして追加できます。

> [!TIP]
> この README を YONDEME.md で開き、Preview と Source を切り替えると、注意枠やコードの書き方と表示を見比べられます。

## 開発する

```bash
# 開発用 Web サーバーを起動
npm ci
npm run dev
```

[開発・ビルド・公開の手順](docs/development.md) · [対応環境と制限](docs/platform-compatibility.md) · [変更履歴](ChangeLog.md)
