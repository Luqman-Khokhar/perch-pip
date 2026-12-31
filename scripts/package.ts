import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8')) as { version: string };
const target = resolve(`release/perch-${version}.zip`);

mkdirSync('release', { recursive: true });
rmSync(target, { force: true });
execFileSync('zip', ['-qr', target, '.'], { cwd: 'dist', stdio: 'inherit' });
console.log(target);
