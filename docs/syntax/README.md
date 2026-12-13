# Yomu syntax definitions

In Settings, choose **言語定義（JSON）をインポート** and select one UTF-8 JSON file. See [a minimal Verilog definition](verilog.yomu-syntax.json). Use a fenced block labelled `verilog` or `v` to try it. Imported definitions are stored locally per installation.

- `schemaVersion`: required, currently `1`. Do not change when editing the rules.
- `language`: required fence label. `aliases` optionally lists other labels. Labels are ASCII case-insensitive; letters, digits and `_+.-` are permitted, with a letter or digit first.
- `keywords`: optional array of case-sensitive whole words.
- `lineComments`: optional literal prefixes ending at the newline.
- `blockComments`: optional pairs of literal `start` and `end` markers, without nesting.
- `strings`: optional entries with a literal `quote` delimiter and optional one-character `escape`. Strings stop at the newline. Where opening markers overlap, the longest wins.
- No executable rules, regexes, theme files or editor plugins. Importing an existing language replaces its definition, but cannot claim another language’s label or override built-ins. The limit is 64 KB per file and 16 imported languages.

Built-ins are Shell (`shell`, `bash`, `sh`, `zsh`; Bash-family highlighting, not C shell) and Python (`python`, `py`, `python3`). Unlabelled, unknown and very long blocks stay plain. Tokens affect preview styling only; the original text stays unchanged.
