import { copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const project = process.env.YOMU_PAGES_REPOSITORY ?? 'yomu-web';
if (!/^[a-z0-9][a-z0-9-]{0,99}$/i.test(project)) throw Error('Invalid Pages repository');
const base = '/' + project + '/';
const build = resolve('dist/pwa/pages');
const stage = resolve('dist/pwa/publish');
const version = process.env.VITE_YONDEME_WEB_VERSION || JSON.parse(await readFile('package.json', 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid Pages release version');
const manifest = JSON.parse(await readFile(join(build, 'manifest.webmanifest'), 'utf8'));
if (manifest.scope !== base || manifest.start_url !== base || manifest.id !== base) {
  throw Error('The Pages build has the wrong base. Rebuild before staging.');
}
const files = await readdir(build, { withFileTypes: true });
if (files.some((file) => !/^(?:assets|index\.html|manifest\.webmanifest|registerSW\.js|sw\.js|workbox-[a-f0-9]+\.js|icon-(?:192|512)\.png|icon\.svg|THIRD-PARTY-LICENSES\.md)$/.test(file.name) || file.isSymbolicLink())) {
  throw Error('Unexpected Pages build file');
}
const assets = await readdir(join(build, 'assets'), { withFileTypes: true });
if (!assets.length || assets.some((file) => !file.isFile() || !/^[\w-]+(?:\.[\w-]+)*-[\w-]{8}\.(?:js|css|woff2?|ttf|png)$/.test(file.name))) {
  throw Error('Unexpected asset file');
}
await rm(stage, { recursive: true, force: true });
await mkdir(join(stage, 'samples'), { recursive: true });
for (const file of files) await cp(join(build, file.name), join(stage, file.name), {recursive: file.isDirectory()});
for (const file of ['verilog-systemverilog.yomu-syntax.json','LICENSE-SystemVerilog.txt']) {
  await copyFile(join('docs/syntax',file), join(stage,'samples',file));
}
await copyFile('node_modules/workbox-build/LICENSE', join(stage,'LICENSE-Workbox.txt'));
await writeFile(join(stage,'.nojekyll'), '');
const readme = await readFile('docs/pwa/README.public.md', 'utf8');
await writeFile(join(stage,'README.md'), readme.replace('{{VERSION}}',version));
console.log('Prepared release ' + version + ' for ' + base + ' in dist/pwa/publish');
