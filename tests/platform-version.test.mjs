import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Web, native bundles and the iOS project use one release version', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version, version);
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version, version);
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)?.[1], version);
  assert.equal(read('src-tauri/Cargo.lock').match(/name = "markdown-viewer"\s+version = "([^"]+)"/)?.[1], version);
  assert.equal(read('src-tauri/gen/apple/project.yml').match(/CFBundleShortVersionString:\s*"?([\d.]+)/)?.[1], version);
  assert.equal(read('src-tauri/gen/apple/markdown-viewer_iOS/Info.plist')
    .match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1], version);
});
