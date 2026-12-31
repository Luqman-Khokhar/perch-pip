import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { BuildOptions } from 'esbuild';
import { context } from 'esbuild';
import { createManifest } from '../src/manifest.ts';

const watch = process.argv.includes('--watch');
const OUT = 'dist';

const shared: BuildOptions = {
  bundle: true,
  target: 'chrome147',
  outdir: OUT,
  loader: { '.css': 'text' },
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  logLevel: 'info',
};

const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string };

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp('static', OUT, { recursive: true });
await writeFile(`${OUT}/manifest.json`, JSON.stringify(createManifest(version), null, 2));

const builds = await Promise.all([
  // Injected files must not leave names behind in the page, so they are wrapped in a function.
  context({ ...shared, format: 'iife', entryPoints: ['src/content.ts', 'src/bridge.ts'] }),
  context({ ...shared, format: 'esm', entryPoints: ['src/background.ts', 'src/options.ts'] }),
]);

if (watch) {
  await Promise.all(builds.map((build) => build.watch()));
} else {
  await Promise.all(builds.map((build) => build.rebuild()));
  await Promise.all(builds.map((build) => build.dispose()));
}
