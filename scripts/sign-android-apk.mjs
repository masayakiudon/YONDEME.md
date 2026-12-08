import { copyFileSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const androidHome = process.env.ANDROID_HOME ?? resolve(root, '.android-sdk-local');
const buildTools = join(androidHome, 'build-tools');
const versions = readdirSync(buildTools).filter((name) => /^\d/.test(name));
versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
if (!versions.length) throw new Error(`Android build-tools not found under ${buildTools}`);

const apksigner = join(buildTools, versions[0], process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
const input = resolve(root, 'src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk');
const outputDir = resolve(root, 'dist/android/arm64');
const output = join(outputDir, 'Yomu-android-arm64-private-test.apk');
const appVersion = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;
const versionedOutput = join(outputDir, `Yomu-android-arm64-private-test_v${appVersion}.apk`);
const temporaryOutput = join(outputDir, '.Yomu-android-arm64-private-test.tmp.apk');
const keyStore = resolve(root, '.android-sdk-local/keystore/yomu-private-test-v2.jks');
const passwordPath = resolve(root, '.android-sdk-local/keystore/yomu-private-test-v2.password');
const expectedCertificate = 'c50f00ae8df7712a2f764e6b6dddfdd55d416b6f471d7108d86bc9dbab9ea75f';

for (const path of [input, keyStore, passwordPath]) {
  try {
    statSync(path);
  } catch {
    throw new Error(`Required Android build/signing file is missing: ${path}`);
  }
}

mkdirSync(outputDir, { recursive: true });
const password = readFileSync(passwordPath, 'utf8').trim();
if (!password) throw new Error('The local Android signing password file is empty.');

function run(args, env = process.env) {
  const result = spawnSync(apksigner, args, { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`apksigner exited with status ${result.status}`);
}

const env = { ...process.env, YOMU_SIGNING_PASSWORD: password };
try {
  rmSync(temporaryOutput, { force: true });
  rmSync(`${temporaryOutput}.idsig`, { force: true });
  run([
    'sign', '--ks', keyStore, '--ks-key-alias', 'yomu-private-test-v2',
    '--ks-pass', 'env:YOMU_SIGNING_PASSWORD', '--key-pass', 'env:YOMU_SIGNING_PASSWORD',
    '--out', temporaryOutput, input
  ], env);

  const result = spawnSync(apksigner, ['verify', '--verbose', '--print-certs', temporaryOutput], {
    encoding: 'utf8',
    env: process.env
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Signed APK verification failed: ${result.stderr}`);
  if (!result.stdout.includes(expectedCertificate)) {
    throw new Error('The signed APK certificate does not match this local test key.');
  }

  renameSync(temporaryOutput, output);
  try {
    renameSync(`${temporaryOutput}.idsig`, `${output}.idsig`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  copyFileSync(output, versionedOutput);
  try {
    copyFileSync(`${output}.idsig`, `${versionedOutput}.idsig`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  console.log(`Signed and verified APK: ${output}`);
  console.log(`Versioned APK: ${versionedOutput}`);
} finally {
  delete env.YOMU_SIGNING_PASSWORD;
  rmSync(temporaryOutput, { force: true });
  rmSync(`${temporaryOutput}.idsig`, { force: true });
}
