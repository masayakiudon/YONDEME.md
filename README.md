# YONDEME.md

旧称は Yomu です。

端末にある文書を、軽快に読むための Markdown ビューアです。Markdown・TXT・JSON・CSV・TSV を開けます。

**[ブラウザで開く](https://masayakiudon.github.io/yomu-web/) · [アプリをダウンロード](https://github.com/masayakiudon/YONDEME.md/releases/latest)**

## インストールと動作環境

| 環境 | 動作環境・入手方法 | 空き容量の目安 |
| --- | --- | --- |
| macOS | Apple Silicon / Intel 共通の DMG | 100 MB |
| Windows | Windows 10 / 11（x64）、WebView2 Runtime。インストーラー入り ZIP | 100 MB（WebView2 未導入時は追加で必要） |
| Android | Android 7.0 以降（arm64）。APK は約20 MB | 100 MB |
| iPadOS | 一般配布は Web / PWA。ネイティブ版は iPadOS 15 以降の開発ビルド | Web / PWA と同じ |
| Web / PWA | 対応ブラウザーで開く。対応端末ではホーム画面に追加可 | 30 MB |

空き容量は通常利用時の目安で、文書や下書きは含みません。[インストールの注意点](docs/user-guide.md#インストール)も参照してください。

## 使い方

1. **ファイルを開く**で端末上の文書を選びます。空の文書は**新規作成**から作れます。
2. **Preview** で読み、**Source** で原文を編集します。虫眼鏡、または `Cmd/Ctrl + F` で文書内を検索できます。
3. 変更を反映するには**保存**、コピーを残すには**名前をつけて保存**を選びます。

> [!NOTE]
> 下書きは端末に残りますが、元のファイルを書き換えるのは、明示的に保存したときだけです。

## 主な機能

- タッチ操作では Preview の先頭から下に引っぱって、開いているファイルを更新。未保存の編集は残します。
- 横にスクロールできる表、脚注カード、注意枠、LaTeX 数式、Mermaid・WaveDrom・Vega-Lite の図。[対応記法とサンプル](docs/markdown-preview.md)
- 保存ボタン横の **ⓘ** で、ファイル情報と原文の行数・文字数を確認。ファイル一覧の長押し／右クリックからも開けます。
- Shell・Python・JSON のコード色分け。単体の JSON ファイルも Preview で色分けします。ほかの言語や独自の記法も、[言語定義 JSON](docs/syntax/README.md) をインポートして追加できます。

> [!TIP]
> この README を YONDEME.md で開き、Preview と Source を切り替えると、注意枠やコードの書き方と表示を見比べられます。

## 試験的な機能

端末内の英語→日本語翻訳は初期設定でオフです。設定 → **試験的な機能** → **翻訳機能を有効化する** にチェックを入れると、対応環境のツールバーに翻訳ボタンが現れます。訳文は Preview のみに表示し、原文は変更しません。精度は端末・文書によって異なります。初回は言語モデルの取得に通信と追加の空き容量が必要です（Windows ではモデルだけで約253 MB）。[対応環境と利用方法](docs/user-guide.md#端末内で翻訳試験的な機能)

## 開発する

```bash
# 開発用 Web サーバーを起動
npm ci
npm run dev
```

[開発・ビルド・公開の手順](docs/development.md) · [対応環境と制限](docs/platform-compatibility.md) · [変更履歴](ChangeLog.md)
