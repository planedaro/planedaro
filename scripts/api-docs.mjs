#!/usr/bin/env node
/**
 * API reference generator and documentation coverage check.
 *
 * TypeDoc does not support TypeScript 7 yet, so this script reads the
 * declaration files that the kit build writes (packages/kit/dist/**.d.ts),
 * follows every public entry from packages/kit/package.json "exports", and
 * collects each exported name with its JSDoc comment and declaration.
 *
 *   node scripts/api-docs.mjs           write one Markdown page per entry into
 *                                       apps/docs/src/content/docs/reference/
 *   node scripts/api-docs.mjs --check   fail when a public name has no JSDoc
 *   node scripts/api-docs.mjs --strict  write the pages, then fail like --check (the docs build
 *                                       uses this, so CI checks coverage with every `pnpm build`)
 *
 * Run it after `pnpm --filter @planedaro/kit build`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const kitDir = join(root, 'packages/kit');
const outDir = join(root, 'apps/docs/src/content/docs/reference');

/** Entries that are not part of the documented API surface. */
const SKIPPED = new Set(['.', './package.json', './paint-worker']);
/** Long value declarations (for example big lookup tables) are cut after this many lines. */
const MAX_DECLARATION_LINES = 40;

/**
 * Split a declaration file into top-level statements, each with the JSDoc
 * block right before it. Strings, template literals and comments are skipped
 * while counting brackets, so a `;` or `}` inside them never ends a statement.
 */
function statements(source) {
  const result = [];
  let i = 0;
  let docs = [];
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (source.startsWith('/**', i)) {
      const end = source.indexOf('*/', i + 3);
      docs.push(source.slice(i, end + 2));
      i = end + 2;
      continue;
    }
    if (source.startsWith('/*', i)) {
      i = source.indexOf('*/', i + 2) + 2;
      continue;
    }
    if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i);
      i = end === -1 ? n : end + 1;
      continue;
    }
    const start = i;
    let depth = 0;
    let sawBlock = false;
    const blockStatement =
      /^(?:export\s+)?(?:declare\s+)?(?:abstract\s+)?(?:interface|class|enum|namespace|module)\b/.test(
        source.slice(start, start + 80),
      );
    while (i < n) {
      const c = source[i];
      if (c === '"' || c === "'" || c === '`') {
        i = skipString(source, i);
        continue;
      }
      if (source.startsWith('//', i)) {
        const end = source.indexOf('\n', i);
        i = end === -1 ? n : end;
        continue;
      }
      if (source.startsWith('/*', i)) {
        i = source.indexOf('*/', i + 2) + 2;
        continue;
      }
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') {
        depth--;
        if (c === '}' && depth === 0) sawBlock = true;
      }
      i++;
      if (depth === 0 && (c === ';' || (blockStatement && sawBlock && c === '}'))) break;
    }
    result.push({ doc: docs.at(-1) ?? '', docs, text: source.slice(start, i).trim() });
    docs = [];
  }
  return result;
}

function skipString(source, i) {
  const quote = source[i];
  i++;
  while (i < source.length) {
    if (source[i] === '\\') i += 2;
    else if (source[i] === quote) return i + 1;
    else i++;
  }
  return i;
}

/** The declaration file a relative module specifier points at. */
function resolveSpecifier(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier).replace(/\.js$/, '');
  for (const candidate of [base + '.d.ts', join(base, 'index.d.ts')]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve "${specifier}" from ${fromFile}`);
}

function parseNames(list) {
  return list
    .split(',')
    .map((part) => part.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((part) => {
      const [name, alias] = part.split(/\s+as\s+/);
      return { name: name.trim(), alias: (alias ?? name).trim() };
    });
}

const DECLARATION =
  /^(?:export\s+)?(?:declare\s+)?(?:abstract\s+)?(function|const|let|var|class|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/;

const moduleCache = new Map();

/**
 * Every name a declaration file exports, mapped to { name, kind, doc, text }.
 * Overloaded functions keep all their signatures.
 */
function moduleExports(file) {
  const cached = moduleCache.get(file);
  if (cached) return cached;
  const exported = new Map();
  moduleCache.set(file, exported);
  const local = new Map();
  const imported = new Map();
  const deferred = [];
  for (const statement of statements(readFileSync(file, 'utf8'))) {
    const { text, doc } = statement;
    let m;
    if ((m = /^import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](.+?)['"]/.exec(text))) {
      for (const { name, alias } of parseNames(m[1])) imported.set(alias, { name, from: m[2] });
      continue;
    }
    if ((m = /^export\s+\*\s+from\s+['"](.+?)['"]/.exec(text))) {
      deferred.push(() => {
        for (const [name, item] of moduleExports(resolveSpecifier(file, m[1]))) {
          if (!exported.has(name)) exported.set(name, item);
        }
      });
      continue;
    }
    if ((m = /^export\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](.+?)['"]/.exec(text))) {
      const names = parseNames(m[1]);
      const specifier = m[2];
      deferred.push(() => {
        const target = moduleExports(resolveSpecifier(file, specifier));
        for (const { name, alias } of names) {
          const item = target.get(name);
          if (!item) throw new Error(`${file}: "${name}" is not exported by ${specifier}`);
          exported.set(alias, { ...item, name: alias });
        }
      });
      continue;
    }
    if ((m = /^export\s+(?:type\s+)?\{([^}]*)\}/.exec(text))) {
      const names = parseNames(m[1]);
      deferred.push(() => {
        for (const { name, alias } of names) {
          let item = local.get(name);
          const link = imported.get(name);
          if (!item && link) item = moduleExports(resolveSpecifier(file, link.from)).get(link.name);
          if (!item) throw new Error(`${file}: cannot find the declaration of "${name}"`);
          exported.set(alias, { ...item, name: alias });
        }
      });
      continue;
    }
    if ((m = DECLARATION.exec(text))) {
      const isExport = text.startsWith('export');
      const target = isExport ? exported : local;
      const previous = target.get(m[2]);
      if (previous && previous.kind === 'function' && m[1] === 'function') {
        previous.text += '\n' + text;
        if (!previous.doc) previous.doc = doc;
      } else {
        target.set(m[2], { name: m[2], kind: m[1], doc, text });
      }
    }
  }
  for (const run of deferred) run();
  return exported;
}

/**
 * The module overview: the first JSDoc block of a file when another block
 * follows it before the first statement, or when it names the entry
 * ("@planedaro/kit/...").
 */
function moduleOverview(file) {
  const fromDeclaration = overviewOf(file);
  if (fromDeclaration) return fromDeclaration;
  // The declaration build sometimes drops the leading comment; fall back to the source file.
  const source = file.replace(/[\\/]dist[\\/]/, '/src/').replace(/\.d\.ts$/, '.ts');
  return existsSync(source) ? overviewOf(source) : '';
}

function overviewOf(file) {
  const first = statements(readFileSync(file, 'utf8'))[0];
  if (!first || !first.docs.length) return '';
  const lead = cleanDoc(first.docs[0]);
  return first.docs.length > 1 || lead.startsWith('@planedaro/kit') ? lead : '';
}

function cleanDoc(doc) {
  if (!doc) return '';
  return doc
    .replace(/^\/\*\*\s?/, '')
    .replace(/\s*\*\/$/, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\* ?/, ''))
    .join('\n')
    .trim();
}

/** Escape HTML outside code spans so text like <planedaro-planet> stays text. */
function escapeProse(text) {
  return text
    .split(/(`[^`]*`)/)
    .map((part, index) =>
      index % 2 ? part : part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    )
    .join('');
}

function docToMarkdown(doc) {
  const text = dropMilestones(cleanDoc(doc)).replace(
    /\{@link\s+([^}\s|]+)(?:[\s|]+([^}]*))?\}/g,
    (_, target, label) => (label ? `${label} (\`${target}\`)` : `\`${target}\``),
  );
  const prose = [];
  const tags = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('```')) fence = !fence;
    if (!fence && /^@\w+/.test(line.trim())) tags.push(line.trim());
    else if (!fence && tags.length && line.trim() && !line.trim().startsWith('```'))
      tags[tags.length - 1] += ' ' + line.trim();
    else prose.push(fence || line.trim().startsWith('```') ? line : escapeProse(line));
  }
  const tagLines = tags.map((tag) => {
    const [, name, rest = ''] = /^@(\w+)\s*([\s\S]*)$/.exec(tag);
    if (name === 'example') return `**Example**\n\n${rest}`;
    if (name === 'param') {
      const [, param, description = ''] = /^(\S+)\s*-?\s*([\s\S]*)$/.exec(rest) ?? [];
      return `- \`${param}\`: ${escapeProse(description)}`;
    }
    return `- **${name}** ${escapeProse(rest)}`;
  });
  return [prose.join('\n').trim(), tagLines.join('\n')].filter(Boolean).join('\n\n');
}

/** Internal milestone tags ("(K7)", "K9: ") mean nothing to readers of the reference. */
function dropMilestones(text) {
  return text.replace(/ ?\(K\d+[a-z]?(?:, K\d+[a-z]?)*\)/g, '').replace(/\bK\d+[a-z]?: /g, '');
}

function shortDeclaration(item) {
  const clean = dropMilestones(item.text.replace(/^export\s+/gm, '').replace(/^declare\s+/gm, ''));
  const lines = clean.split('\n');
  // Interfaces and types are shown whole; only long value declarations (lookup tables) are cut.
  if (!['const', 'let', 'var'].includes(item.kind) || lines.length <= MAX_DECLARATION_LINES) return clean;
  return [
    ...lines.slice(0, MAX_DECLARATION_LINES),
    '  // … shortened, see the source for the full list',
  ].join('\n');
}

/** @type {Array<[string, string[]]>} */
const KIND_GROUPS = [
  ['Functions', ['function']],
  ['Classes', ['class']],
  ['Constants', ['const', 'let', 'var', 'enum', 'namespace']],
  ['Types', ['interface', 'type']],
];

function entryPage(entry, file, items) {
  const importPath = '@planedaro/kit' + entry.slice(1);
  const slug = entry.slice(2);
  const lines = [
    '---',
    `title: ${slug}`,
    `description: Generated reference for ${importPath}.`,
    'editUrl: false',
    '---',
    '',
    '<!-- Generated by scripts/api-docs.mjs from the kit declaration files. Do not edit. -->',
    '',
    '```ts',
    `import { … } from '${importPath}';`,
    '```',
    '',
  ];
  const overview = moduleOverview(file);
  if (overview) {
    // Drop the "@planedaro/kit/<entry>" title line; the page already says it.
    const rest = overview.replace(/^@planedaro\/kit\S*\s*(?:[—-]\s*)?/, '');
    const body = rest.charAt(0).toUpperCase() + rest.slice(1);
    lines.push(docToMarkdown(`/** ${body} */`), '');
  }
  const sorted = [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const [title, kinds] of KIND_GROUPS) {
    const group = sorted.filter((item) => kinds.includes(item.kind));
    if (!group.length) continue;
    lines.push(`## ${title}`, '');
    for (const item of group) {
      lines.push(
        `### ${item.name}`,
        '',
        docToMarkdown(item.doc),
        '',
        '```ts',
        shortDeclaration(item),
        '```',
        '',
      );
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

function publicEntries() {
  const pkg = JSON.parse(readFileSync(join(kitDir, 'package.json'), 'utf8'));
  return Object.entries(pkg.exports)
    .filter(([entry]) => !SKIPPED.has(entry))
    .map(([entry, target]) => ({ entry, file: join(kitDir, target.types) }));
}

const check = process.argv.includes('--check');
const strict = process.argv.includes('--strict');
const entries = publicEntries();
for (const { file } of entries) {
  if (!existsSync(file)) {
    console.error(`Missing ${file}. Build the kit first: pnpm --filter @planedaro/kit build`);
    process.exit(1);
  }
}

let total = 0;
const missing = [];
const index = [];
for (const { entry, file } of entries) {
  const items = moduleExports(file);
  total += items.size;
  for (const item of items.values()) {
    if (!cleanDoc(item.doc)) missing.push(`${entry.slice(2)}: ${item.name}`);
  }
  index.push({ entry, count: items.size, overview: moduleOverview(file) });
  if (!check) {
    mkdirSync(outDir, { recursive: true });
    // "./packs/cute" becomes packs-cute.md: every page sits in the one reference folder.
    writeFileSync(join(outDir, `${entry.slice(2).replaceAll('/', '-')}.md`), entryPage(entry, file, items));
  }
}

if (check || strict) {
  if (missing.length) {
    console.error(`${missing.length} of ${total} public names have no JSDoc comment:`);
    for (const line of missing) console.error('  ' + line);
    process.exit(1);
  }
  console.log(`API docs: all ${total} public names in ${entries.length} entries have a JSDoc comment.`);
}
if (!check) {
  console.log(`API docs: wrote ${entries.length} reference pages (${total} names) to ${outDir}.`);
  if (missing.length && !strict)
    console.warn(`${missing.length} names have no JSDoc yet; run with --check for the list.`);
}
