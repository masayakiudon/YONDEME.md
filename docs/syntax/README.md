# YONDEME.md syntax definitions

In Settings, choose **言語定義（JSON）をインポート** and select one UTF-8 JSON file. Imported definitions are stored locally per installation.

- [Verilog/SystemVerilog for Yomu 0.9.1 or later](verilog-systemverilog.yomu-syntax.json): keywords, control words, types, system tasks, numbers and backtick directives/macros. Fence labels are `verilog`, `v`, `systemverilog`, `sv`, `vh` and `svh`. Importing it replaces the original `verilog` definition.
- [Minimal Verilog definition](verilog.yomu-syntax.json): schema 1 example for older Yomu releases; labels `verilog` and `v`.

## Fields common to both versions

- `schemaVersion`: required. Use `1` for the basic rules below, or `2` to enable the additional fields in Yomu 0.9.0 and later.
- `language`: required fence label. `aliases` optionally lists other labels. Labels are ASCII case-insensitive; letters, digits and `_+.-` are permitted, with a letter or digit first.
- `keywords`: optional array of case-sensitive whole words.
- `lineComments`: optional literal prefixes ending at the newline.
- `blockComments`: optional pairs of literal `start` and `end` markers, without nesting.
- `strings`: optional entries with a literal `quote` delimiter and optional one-character `escape`. Strings stop at the newline. Where opening markers overlap, the longest wins.

## Optional fields in schema 2

- `controlKeywords`: optional whole words in a separate purple token class (Yomu 0.9.1 or later). Do not repeat words from this list in other word lists.
- `types` and `builtIns`: additional case-sensitive word lists with separate token classes. A word can appear in just one of these or `keywords`.
- `numberStyle`: use `"verilog"` for decimal, real/exponent, time, based and unsized bit literals. Omit to leave numeric styling off.
- `identifierPrefixes`: literal punctuation prefixes followed by an identifier. For example, a backtick colors the directive or macro name, not the rest of the line. Comments and strings take precedence.

The Verilog vocabulary was adapted from the [SystemVerilog Language Support extension](https://marketplace.visualstudio.com/items?itemName=eirikpre.systemverilog), version 0.15.0, and supplemented with common system tasks. See the [upstream MIT license](LICENSE-SystemVerilog.txt). No extension code, TextMate rules or theme colors are imported. User-defined identifiers, declaration names and language-server semantics are not classified.

## Limits

No executable rules, user-defined regexes, theme files or editor plugins. Importing an existing language replaces its definition, but cannot claim another language’s label or override built-ins. The limit is 64 KB per file and 16 imported languages.

Built-ins include Shell (`shell`, `bash`, `sh`, `zsh`; Bash-family highlighting, not C shell) and Python (`python`, `py`, `python3`; control keywords use the same purple style as schema 2 definitions), and JSON (`json`). Standalone `.json` files also use the built-in JSON highlighter in Preview. Unlabelled, unknown and very long blocks stay plain. Tokens affect preview styling only; the original text stays unchanged.
