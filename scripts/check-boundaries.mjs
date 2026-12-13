// Enforces the package boundaries described in packages/kit/src/README.md.
//  - packages/kit never imports from apps/ (the library must stay independent of its users)
//  - three.js-free entries (core, mixer, edit, card, locales) never import three, not even through
//    another area of the kit (a relative import into planet/, view/, galaxy/ ... would pull it in)
//  - recipe code (core, mixer, edit) uses only exact maths, so a seed gives the same recipe in every
//    browser: Math.sin, cos, atan2, hypot, pow, ** ... differ between engines (use core/dmath)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, resolve, sep, relative } from 'node:path';

const root = resolve('.');
const kitSrc = resolve('packages/kit/src');
const threeFree = ['core', 'mixer', 'edit', 'card', 'locales'];
const problems = [];
const exactOnly = ['core', 'mixer', 'edit'];
const inexactRe =
  /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|pow|cbrt|hypot)\b|[\w)\]]\s*\*\*\s*[\w(]/;

function walk(dir, fn) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, fn);
    else if (/\.(ts|mts|js|mjs)$/.test(name)) fn(p);
  }
}

// `import x from '…'`, `export … from '…'`, `import('…')` and bare `import '…'` (side effects only).
const importRe =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]/gm;

walk(kitSrc, (file) => {
  const src = readFileSync(file, 'utf8');
  const area = relative(kitSrc, file).split(sep)[0];
  if (exactOnly.includes(area) && !file.endsWith(`${sep}dmath.ts`)) {
    src.split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      if (/^\s*\*/.test(code)) return; // doc comment line
      if (inexactRe.test(code))
        problems.push(`${relative(root, file)}:${i + 1}: inexact maths in ${area}/ — use core/dmath`);
    });
  }
  for (const m of src.matchAll(importRe)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec.startsWith('.')) {
      const target = resolve(join(file, '..'), spec);
      if (!(target + sep).startsWith(kitSrc + sep))
        problems.push(`${relative(root, file)}: "${spec}" leaves packages/kit/src`);
      else if (threeFree.includes(area)) {
        const to = relative(kitSrc, target).split(sep)[0];
        if (to && !threeFree.includes(to))
          problems.push(
            `${relative(root, file)}: "${spec}" — ${area}/ is three-free and must not import ${to}/`,
          );
      }
    }
    if (/(^|\/)apps\//.test(spec) || spec.startsWith('@planedaro/lab') || spec.startsWith('@planedaro/web')) {
      problems.push(`${relative(root, file)}: "${spec}" imports an app`);
    }
    if (threeFree.includes(area) && /^three(\/|$)/.test(spec)) {
      problems.push(`${relative(root, file)}: "${spec}" — ${area}/ must not import three`);
    }
  }
});

// Apps may only use the public entry points of the kit.
for (const app of existsSync('apps') ? readdirSync('apps') : []) {
  const dir = resolve('apps', app, 'src');
  if (!existsSync(dir)) continue;
  walk(dir, (file) => {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(importRe)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (/packages\/kit\//.test(spec) || /^@planedaro\/kit\/(src|dist)\//.test(spec)) {
        problems.push(`${relative(root, file)}: "${spec}" reaches into the kit; use @planedaro/kit/<entry>`);
      }
    }
  });
}

if (problems.length) {
  console.error('Boundary check failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('Boundary check passed.');
