# YONDEME.mdへようこそ

**ファイルを開く**で端末上の文書を選ぶか、**新規作成**で空の下書きを作れます。

| やりたいこと | 操作 |
| --- | --- |
| 文書を読む | **Preview** |
| 原文を確認・編集する | **Source** |
| 文書の中を探す | 虫眼鏡、または `Cmd/Ctrl + F` |
| 表の幅や色を変える | 左ペインの歯車 |

> [!NOTE]
> 下書きは端末に残ります。元のファイルを書き換えるには、右上から明示的に**保存**してください。

## Androidで相対画像を表示する

画像の場所が `images/photo.png` のように文書からの相対パスで書かれている場合、**画像の読み取りを許可**を押します。Androidの画面でMarkdownが入っているフォルダを確認し、**このフォルダを使用**を選んでください。キャンセルしても本文は読めます。

## Markdownを試す

脚注番号にマウスを重ねるか、タップすると、その場で注を読めます。[^footnote]

**Source** に切り替えると、注意枠や脚注、この Shell コードの書き方を確認できます。

```bash
# Shell と Python は標準で色分けされます
printf '%s\n' 'Hello, YONDEME.md!'
```

[数式・図などのサンプルを見る](https://github.com/masayakiudon/Yomu-MarkdownViewer/blob/main/docs/markdown-preview.md)

[^footnote]: タッチ画面では、カードの外をタップすると閉じます。
