#!/usr/bin/env node
/**
 * Copies the kit's version from packages/kit/package.json into the `VERSION` constant of
 * packages/kit/src/core/index.ts. Runs after `changeset version` (`pnpm release:version`), so
 * the library always reports the version it was released as (a unit test checks the two match).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'packages/kit/package.json'), 'utf8'));
const file = join(root, 'packages/kit/src/core/index.ts');
const source = readFileSync(file, 'utf8');
const pattern = /export const VERSION = '[^']*';/;
if (!pattern.test(source)) {
  console.error(`No "export const VERSION = '…';" line in ${file}`);
  process.exit(1);
}
const next = source.replace(pattern, `export const VERSION = '${version}';`);
if (next !== source) writeFileSync(file, next);
console.log(`VERSION is ${version}`);
