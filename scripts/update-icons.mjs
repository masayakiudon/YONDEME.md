import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root = process.cwd();
const master = resolve('docs/images/yomu-icon.svg');
const source = readFileSync(master, 'utf8');
const glyph = source.match(/<g fill="([^"]+)">([\s\S]*?)<\/g>/);
const background = source.match(/<rect[^>]+fill="([^"]+)"\/>/);
if (!glyph || !background) throw Error('Expected a background rect and a single glyph group in public/icon.svg');
const work = mkdtempSync(join(tmpdir(), 'yomu-icons-'));
const native = join(work, 'native');
const web = join(work, 'web');
const android = resolve('src-tauri/gen/android/app/src/main/res');
const apple = resolve('src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset');
const cli = resolve('node_modules/@tauri-apps/cli/tauri.js');
function generate(dir, args) {
  mkdirSync(dir);
  const run = spawnSync(process.execPath, [cli, 'icon', master, '-o', dir, ...args], { cwd: root, stdio: 'inherit' });
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Tauri icon generation failed');
}
try {
  generate(native, ['--ios-color', background[1]]);
  generate(web, ['-p', '192', '-p', '512']);
  cpSync(master, 'public/icon.svg');
  for (const size of [192, 512]) cpSync(join(web, `${size}x${size}.png`), `public/icon-${size}.png`);
  cpSync(native, 'src-tauri/icons', { recursive: true });
  cpSync(join(native, 'ios'), apple, { recursive: true });
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const mipmap = `mipmap-${density}`;
    cpSync(join(native, 'android', mipmap), join(android, mipmap), { recursive: true });
  }
  // Keep the full glyph inside the adaptive safe area, independent of the launcher's mask.
  const paths = [...glyph[2].matchAll(/<path d="([^"]+)"/g)]
    .map(([, d]) => `    <path android:fillColor="${glyph[1]}" android:pathData="${d}"/>`).join('\n');
  writeFileSync(join(android, 'drawable-v24/ic_launcher_foreground.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group android:translateX="22" android:translateY="22">
${paths}
  </group>
</vector>
`);
  writeFileSync(join(android, 'drawable/ic_launcher_background.xml'), `<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="${background[1]}"/>
</shape>
`);
  const adaptive = join(android, 'mipmap-anydpi-v26');
  mkdirSync(adaptive, { recursive: true });
  writeFileSync(join(adaptive, 'ic_launcher.xml'), `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/ic_launcher_background"/>
  <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`);
} finally {
  rmSync(work, { force: true, recursive: true });
}
