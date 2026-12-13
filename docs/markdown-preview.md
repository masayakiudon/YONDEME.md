# Markdown プレビューの拡張記法

以下の機能はプレビューだけに適用され、Source の原文は変わりません。数式と図は端末内で描画し、入力を外部サービスに送信しません。

## 脚注と注意枠

```markdown
本文から補足を参照します。[^details]

[^details]: 脚注には **Markdown の書式**も使えます。

> [!NOTE]
> ここに補足を書きます。

> [!WARNING]
> この操作は元に戻せません。
```

脚注番号で文書末尾の注へ移動し、↩ で元の参照へ戻ります。注意枠は `NOTE`、`TIP`、`IMPORTANT`、`WARNING`、`CAUTION` に対応します。

## LaTeX 数式

本文中は `$…$`、独立した数式は `$$…$$` で囲みます。数式だけを表示する機能で、TeX 文書全体や TikZ は実行しません。

```markdown
二乗和は $x^2 + y^2$ です。

$$
\int_{0}^{1} x^2 \, dx = \frac{1}{3}
$$
```

## 図・データグラフ

Markdown のコードフェンスに言語名を書きます。横幅の広い図は図の枠内で横スクロールできます。対応外や不正な入力はプレビューで元のコードを表示します。

### Mermaid

最初の対応範囲はフローチャート（`flowchart` / `graph`）とシーケンス図（`sequenceDiagram`）です。JavaScript、HTML ラベル、クリック操作や文書内からの設定変更は有効にしません。

```mermaid
flowchart LR
  A[受付] --> B[確認]
  B --> C[完了]
```

### WaveDrom

`signal` を使ったタイミング図に対応します。標準の WaveJSON と同様、キーの引用符を省略したり、シングルクォートを使ったりできます。レジスター図・独自スキンには対応しません。

```wavedrom
{ signal: [
  { name: 'clk',  wave: 'p......' },
  { name: 'data', wave: 'x.345x.', data: ['A', 'B', 'C'] }
] }
```

### Vega-Lite

データを `data.values` に直接書いた静的グラフに対応します。グラフの種類は `bar`、`line`、`point`、`area`。X・Y 軸とカテゴリ別の色を指定できます。1〜300 行が対象です。外部データ、変換、式、インタラクションは利用できません。

```vega-lite
{
  "data": { "values": [
    { "月": "1月", "件数": 12 },
    { "月": "2月", "件数": 18 },
    { "月": "3月", "件数": 16 }
  ] },
  "mark": "bar",
  "encoding": {
    "x": { "field": "月", "type": "nominal" },
    "y": { "field": "件数", "type": "quantitative" }
  }
}
```
