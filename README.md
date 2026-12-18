# YONDEME.md

旧称は Yomu です。

端末にある文書を、軽快に読むための Markdown ビューアです。Markdown・TXT・JSON・CSV・TSV を開けます。

**[ブラウザで開く](https://masayakiudon.github.io/yomu-web/) · [アプリをダウンロード](https://github.com/masayakiudon/YONDEME.md/releases/latest)**

## インストールと動作環境

| 環境 | 動作環境・入手方法 | v1.3.0 のサイズ目安 | 空き容量の目安 |
| --- | --- | --- | --- |
| macOS | Apple Silicon / Intel 共通版。翻訳は macOS 15 以降 | 展開したアプリ約32 MB | 100 MB ＋ 翻訳に使う OS の言語データ |
| Windows | Windows 10 / 11（x64）、WebView2 Runtime。インストーラー入り ZIP | ZIP 約10 MB | 100 MB（翻訳するなら500 MB）。WebView2 未導入時はさらに空きが必要 |
| Android | Android 7.0 以降（arm64）、APK | APK 約34 MB | 150 MB（翻訳モデルの初回取得を含む目安） |
| iPadOS（開発版） | iPadOS 15 以降。翻訳は iPadOS 18 以降。一般利用は下記 Web 版 | 開発ビルドのアプリ約9 MB | 100 MB ＋ 翻訳に使う OS の言語データ |
| Web / PWA | 対応ブラウザーで開く。対応端末ではホーム画面に追加可 | オフライン用のアプリデータ約8 MB | 30 MB ＋ 翻訳に使うブラウザーの言語データ |

サイズは v1.3.0 ビルドの実測を丸めた値で、空き容量はインストールや一時ファイルを見込んだ推奨値です。翻訳モデルは初回使用時に別途取得します（Windows は約253 MB）。文書や下書きの容量は含みません。公開中の配布版は、ここに記載した v1.3.0 とサイズや機能が異なる場合があります。インストールの注意点は [使い方ガイド](docs/user-guide.md#インストール) を参照してください。

## 使い方

1. **ファイルを開く**で端末上の文書を選びます。空の文書は**新規作成**から作れます。
2. **Preview** で読み、**Source** で原文を編集します。虫眼鏡、または `Cmd/Ctrl + F` で文書内を検索できます。
3. 変更を反映するには**保存**、コピーを残すには**名前をつけて保存**を選びます。

> [!NOTE]
> 下書きは端末に残りますが、元のファイルを書き換えるのは、明示的に保存したときだけです。

## Markdownでできること

- 横にスクロールできる表、脚注カード、注意枠、LaTeX 数式、Mermaid・WaveDrom・Vega-Lite の図。[対応記法とサンプル](docs/markdown-preview.md)
- 英語のMarkdownやテキストを端末内で日本語に翻訳（対応環境のみ）。訳文はPreviewにだけ表示し、原文は変更しません。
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
