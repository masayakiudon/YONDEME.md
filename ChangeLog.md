# ChangeLog

## 1.5.1 (Web / PWA)

- Stop waiting for unresponsive browser translation APIs and show which stage failed. The Stop button also works while checking the model.

## 1.5.0

- Show document properties and source counts from the toolbar or the file tab context menu.

- Reload the open file by pulling down at the top of Preview on touch devices, without overwriting unsaved edits.
- Make translation an opt-in experimental feature, disabled by default.

- Work around the Android release optimizer preventing ML Kit translation from initializing. Keep native library compression enabled.

- Compress bundled native libraries in the direct-download Android release APK.
- Distinguish Android translation engine initialization failures from model download and translation failures.

- Report Android translation setup, model, conversion, and response errors separately without including document text.

- Translate long documents in engine-specific batches. Show translated sections as they finish, without requiring users to split their files.

- Translate English Markdown and plain text to Japanese on-device, with a separate read-only Preview that never modifies the source.
- Add compact SVG buttons for source copy and translation.

- Keep the app frame fixed while the file list and document panes scroll.

- Add a distinct sidebar wordmark; use YONDEME for launcher labels and YONDEME.md in the app and documentation.

- Rename the displayed product from Yomu to YONDEME.md without changing URLs, app identifiers, or existing installer identities.

- Highlight JSON in Markdown code blocks and in standalone JSON Preview without changing the original formatting.

- Link Source and Preview scrolling to the same document lines in split view.

- Close and reopen the file sidebar on desktop without resizing the window.
- Optionally display Source and Preview side by side, with a single view at narrower widths.
- Align the macOS, Windows, iOS, Android, and Web/PWA version metadata at 1.1.0.

- Fix macOS Finder document opens and let desktop users drop supported files onto the window. Grant access only to those files.

- Fix Web preview image folders when the browser returns two handles for the same unchanged Markdown; show image read failures in Preview.

- Allow Android to read relative Markdown images inside a user-approved folder and explain the flow in Welcome.

- Launch the installed Windows release without opening a console window.

- Shorten the README, move practical details to focused guides, and refresh the bundled Welcome Markdown without overwriting edits.

## 1.0.0

- Preview footnotes in place on mouse hover, keyboard focus, or touch, with tap-away dismissal.

- Show the running build version unobtrusively at the bottom of the sidebar.

- Render footnotes, GitHub-style alerts, LaTeX math, Mermaid flowcharts and sequence diagrams, WaveDrom timing diagrams, and static inline Vega-Lite charts in local Markdown Preview.

## 0.9.x and earlier previews

- Load supported Markdown images relative to the source document with bounded, read-only access. Bump to 0.9.5.

- Decode linked local files when native Tauri IPC returns a byte array instead of an ArrayBuffer. Bump to 0.9.4.

- Show link destinations on hover, open linked Markdown and JSON in separate tabs instead of navigating away, and add a persistent Source soft-wrap setting. Bump to 0.9.3.

- Reuse the purple control-keyword styling for built-in Python highlighting while keeping its grammar and other token styles. Bump to 0.9.2.

- Separate Verilog/SystemVerilog procedural and control words from declaration keywords in Preview. Bump to 0.9.1.

- Add optional schema 2 syntax definitions for separate type, number, system task and macro highlighting. Supply a Verilog/SystemVerilog definition and retain schema 1 compatibility. Bump to 0.9.0.

- Show successful saves next to the document title without shifting the document. Bump to 0.8.1.

- Add VS Code Light+-inspired Shell/Python highlighting, optional JSON language definitions, and creation and renaming of blank unsaved drafts. Bump to 0.8.0.

- Replace the palette preset list with a compact dropdown and keep the settings panel open when changing colours. Bump to 0.7.1.

- Add an optional current-section heading trail to Markdown Preview, with a persistent maximum heading level from H1 through H6. Bump to 0.7.0.

- Preserve the reading position when switching Source and Preview, and add in-document search with previous/next matches. Bump to 0.6.0.

- Center the slanted hash mark and balance its crossbars. Keep the icon master under docs/images. Bump to 0.5.4.

- Replace the placeholder icons with Yomu’s ivory Markdown heading and text mark. Bump to 0.5.3.

- Keep file names on one clipped line and close buttons inside the sidebar; scroll only the selected overflowing name, respecting reduced motion. Bump to 0.5.2.

- Preserve both preview scroll offsets when confirming or canceling a cell edit, including during mobile keyboard dismissal. Bump to 0.5.1.

- Add opt-in preview editing for plain text and existing CSV/TSV cells, restore local tabs and pending drafts, and add an iPad build target for 0.5.0.

- Add editable Source, explicit Save and Save As, and dirty-tab indicators with confirmation before discarding a draft. Bump to 0.4.0.

- Use one table renderer and width setting for Markdown, CSV, and new TSV previews. Cap horizontal tables at three viewport widths and fix fit mode for wide tables. Bump to 0.3.0.

- Register Android Yomu as a viewer for CSV documents opened by compatible file managers.

- Add read-only UTF-8 CSV support with a scrollable table preview and raw source view. Bump the app version to 0.2.0.

- Bump app and distributable version to 0.1.1; cap scrollable Markdown tables at three viewport widths inside a dedicated horizontal scroller.
- Show real document names for Android `content://` launches and PWA file handling, add mobile drawer close/outside-tap behavior, move settings to an icon-only button in the sidebar, and add a persistent fit-to-width/horizontal-scroll table setting.
- Generate an additional version-suffixed Android APK (`..._v<package-version>.apk`) so transferred builds are easier to distinguish.
- Fix Android's in-app file picker handling for extension-filter limitations and opaque `content://` document IDs; report partial read failures without discarding successfully opened files.
- Add subtle rules under level-one and level-two Markdown headings and selectable red, blue, green, neutral, and amber color palettes.
- Explain that installing the PWA from a LAN HTTP address requires trusted HTTPS; HTTP LAN remains suitable for previewing the page.
- Build a macOS Apple Silicon app bundle into `dist/macos/apple-silicon/`.
- Respect Android status-bar and display-cutout insets on the content root so the document title and toolbar controls remain tappable.
- Avoid a secure-context-only UUID API at startup so the app renders from a plain HTTP LAN preview.
- Organize Web, PWA, and Android build outputs under platform-specific `dist/` directories and add a signed arm64 APK build command.
- Add an installable arm64 Android APK to local `dist/`, signed with a replacement private-test key; existing Preview 2 installs must be removed before installing it.
- Register Android Yomu for `.md` / `.markdown` VIEW intents and load shared `content://` documents on cold and warm launches.
- Add a locally signed, arm64 Android release APK for private sideload testing and document its installation and verification steps. The APK and its signing key are excluded from Git.

## 0.1.0 - Phase 0 PoC

- Svelte / TypeScript / Vite の共通フロントエンドを追加。
- Source / Preview、複数ファイルの読み込みと切り替え、読み取り専用表示を試作。
- PWA と Tauri 2 のビルド設定の土台を追加。
- Web/PWA のファイル picker、PWA file handler 宣言、コピー結果通知を追加。
- Tauri のネイティブファイル picker と読み取り権限を追加。
- Web/PWA build と macOS Tauri app のビルド・基本操作を確認。
- Android PWA 用 192/512px アイコン、モバイルファイル選択後のメニュー復帰、Pages 配下の build 設定を追加。
- 正式表示名を Yomu に統一し、Android 実機確認用の手順を追加。
