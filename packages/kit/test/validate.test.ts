import { afterEach, describe, expect, it } from 'vitest';
import {
  LIMITS,
  cleanName,
  defaultPlanet,
  ids,
  isKnown,
  register,
  resetRegistry,
  validatePlanet,
} from '../src/core/index';

const v = (x: unknown) => validatePlanet(x);

describe('validatePlanet: basics', () => {
  it('turns anything into a valid default planet', () => {
    for (const x of [undefined, null, 42, 'text', [], true]) {
      const { recipe, warnings } = v(x);
      expect(recipe.kind).toBe('planet');
      expect(recipe.v).toBe(2);
      expect(warnings.length).toBeGreaterThan(0);
    }
  });

  it('keeps a clean recipe unchanged and silent', () => {
    const d = defaultPlanet(77);
    const { recipe, warnings } = v(d);
    expect(recipe).toEqual(d);
    expect(warnings).toEqual([]);
  });

  it('falls back on unknown card ids with a warning', () => {
    const { recipe, warnings } = v({ seed: 3, mix: { topic: 'casino', style: 'ink' } });
    expect(recipe.mix.topic).toBe('tea-house');
    expect(recipe.mix.style).toBe('ink');
    expect(warnings.join()).toContain('unknown topic');
  });

  it('clamps and rounds numbers, ignores NaN and Infinity', () => {
    const { recipe } = v({
      mix: { tempo: 7 },
      body: { wear: 0.123456 },
      atmosphere: { glow: NaN, clouds: -Infinity },
    });
    expect(recipe.mix.tempo).toBe(1);
    expect(recipe.body.wear).toBe(0.12);
    expect(recipe.atmosphere.glow).toBe(0.35);
    expect(recipe.atmosphere.clouds).toBe(0);
  });

  it('normalises colours and drops bad ones', () => {
    const { recipe } = v({
      palette: { main: '#ABC', accent: 'red', extra: ['#112233', 'nope', '#fff', '#000', '#123', '#456'] },
    });
    expect(recipe.palette.main).toBe('#aabbcc');
    expect(recipe.palette.accent).toBe('#e8c27a');
    expect(recipe.palette.extra).toEqual(['#112233', '#ffffff', '#000000', '#112233']);
  });

  it('rejects a bad seed', () => {
    for (const seed of [-1, 1.5, 2 ** 32, '5']) expect(v({ seed }).recipe.seed).toBe(1);
    expect(v({ seed: 2 ** 32 - 1 }).recipe.seed).toBe(2 ** 32 - 1);
  });

  it('accepts only real birth times', () => {
    expect(v({ born: '2026-12-09T08:30' }).recipe.born).toBe('2026-12-09T08:30');
    for (const born of [
      '2026-02-30T10:00',
      '2026-13-01T00:00',
      '2026-12-09 08:30',
      '1800-01-01T00:00',
      '2026-01-01T24:00',
    ])
      expect(v({ born }).recipe.born).toBeNull();
    expect(v({ born: '2028-02-29T12:00' }).recipe.born).toBe('2028-02-29T12:00');
  });

  it('accepts only well-formed parent catalogue numbers', () => {
    expect(v({ from: 'PL · 7K3M-QX9A' }).recipe.from).toBe('PL · 7K3M-QX9A');
    expect(v({ from: 'PL · 7K3M-QX9I' }).recipe.from).toBeNull(); // I is not in the alphabet
    expect(v({ from: '<script>' }).recipe.from).toBeNull();
  });
});

describe('cleanName', () => {
  it('removes invisible, bidi and markup characters', () => {
    expect(cleanName('Ay​çiçeği‮')).toBe('Ayçiçeği');
    expect(cleanName('<b>Kedi</b>')).toBe('bKedi/b');
    expect(cleanName('  çok    boşluk  ')).toBe('çok boşluk');
  });

  it('limits combining marks (no zalgo text)', () => {
    const zalgo = 'a' + '́'.repeat(30);
    expect(Array.from(cleanName(zalgo).normalize('NFD')).length).toBeLessThanOrEqual(3);
  });

  it('cuts by code point, never splitting an emoji', () => {
    const s = cleanName('🪐'.repeat(40));
    expect(Array.from(s).length).toBe(LIMITS.nameMax);
    expect(s).toBe('🪐'.repeat(LIMITS.nameMax));
  });

  it('keeps Turkish letters', () => {
    expect(cleanName('Şeker İğne Ğüç')).toBe('Şeker İğne Ğüç');
  });

  it('returns an empty string for non-strings', () => {
    expect(cleanName(12)).toBe('');
  });
});

describe('limits', () => {
  it('keeps at most 3 rings and 4 moons', () => {
    const { recipe, warnings } = v({
      rings: Array.from({ length: 9 }, () => ({})),
      moons: Array.from({ length: 9 }, () => ({})),
    });
    expect(recipe.rings).toHaveLength(LIMITS.rings);
    expect(recipe.moons).toHaveLength(LIMITS.moons);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps ring outer radius above inner', () => {
    const { recipe } = v({ rings: [{ inner: 3, outer: 1 }] });
    const r = recipe.rings[0]!;
    expect(r.outer).toBeGreaterThan(r.inner);
  });

  it('caps nodes and moving nodes', () => {
    // Spread over the sphere (golden-angle spiral), so the per-cell cap does not cut them first.
    const nodes = Array.from({ length: 500 }, (_, i) => ({
      id: `n${i}`,
      family: 'tree',
      motion: ['sway'],
      at: [(i * 0.618034) % 1, Math.acos(1 - (2 * (i + 0.5)) / 500) / Math.PI],
    }));
    const { recipe } = v({ nodes });
    expect(recipe.nodes).toHaveLength(LIMITS.nodes);
    expect(recipe.nodes.filter((n) => n.motion.length).length).toBe(LIMITS.movingNodes);
  });

  it('caps sketch points', () => {
    const big = Array.from({ length: 5000 }, (_, i) => i % 1000);
    const { recipe } = v({ sketches: { s1: { strokes: [big, big, big] } } });
    const pts = recipe.sketches.s1!.strokes.reduce((n, s) => n + s.length / 2, 0);
    expect(pts).toBeLessThanOrEqual(LIMITS.pointsPerSketch);
  });

  it('limits extension data in size and depth and drops dangerous keys', () => {
    const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
    const { recipe } = v({
      extra: { deep, ['__proto__']: { hacked: true }, long: 'x'.repeat(1000) },
      futureField: 5,
    });
    expect(JSON.stringify(recipe.extra)).not.toContain('hacked');
    expect((recipe.extra.long as string).length).toBe(200);
    expect(recipe.extra.futureField).toBe(5);
    expect(JSON.stringify(recipe.extra)).not.toContain('"f"');
    expect(({} as Record<string, unknown>).hacked).toBeUndefined();
  });
});

describe('node tree', () => {
  it('drops nodes with unknown families, missing sketches or bad ids', () => {
    const { recipe } = v({
      nodes: [
        { id: 'a', family: 'desk' },
        { id: 'b', family: 'spaceship' },
        { id: 'c', sketch: 'nope' },
        { id: 'BAD', family: 'desk' },
        { id: 'a', family: 'mug' },
        { id: 'd', family: 'desk', sketch: 's' },
      ],
    });
    expect(recipe.nodes.map((n) => n.id)).toEqual(['a']);
  });

  it('builds a stack: desk → books → cat', () => {
    const { recipe, warnings } = v({
      nodes: [
        { id: 'desk', family: 'desk', at: [0.2, 0.3], slots: { top: ['bk'] } },
        { id: 'bk', family: 'book', at: [0.9, 0.9], slots: { top: ['cat'] } },
        { id: 'cat', sketch: 's1', convert: 'inflate', class: 'cat' },
      ],
      sketches: { s1: { strokes: [[0, 0, 100, 100]] } },
    });
    expect(warnings).toEqual([]);
    const [desk, bk, cat] = recipe.nodes;
    expect(desk!.at).toEqual([0.2, 0.3]);
    expect(bk!.at).toBeUndefined(); // children sit in a slot
    expect(cat!.slots).toEqual({});
    expect(cat!.convert).toBe('inflate');
  });

  it('gives each child one parent', () => {
    const { recipe, warnings } = v({
      nodes: [
        { id: 'a', family: 'shelf', slots: { s: ['c'] } },
        { id: 'b', family: 'shelf', slots: { s: ['c'] } },
        { id: 'c', family: 'mug' },
      ],
    });
    expect(recipe.nodes[1]!.slots).toEqual({});
    expect(warnings.join()).toContain('two parents');
  });

  it('breaks cycles and gives the freed node a surface position', () => {
    const { recipe, warnings } = v({
      nodes: [
        { id: 'a', family: 'shelf', slots: { s: ['b'] } },
        { id: 'b', family: 'shelf', slots: { s: ['c'] } },
        { id: 'c', family: 'shelf', slots: { s: ['a'] } },
        { id: 'd', family: 'mug', slots: { s: ['d'] } },
      ],
    });
    expect(warnings.join()).toContain('cycle');
    const roots = recipe.nodes.filter((n) => n.at);
    expect(roots.map((n) => n.id).sort()).toEqual(['a', 'd']);
    expect(recipe.nodes[3]!.slots).toEqual({});
  });

  it('keeps a node that sits below a loop attached to its parent', () => {
    // x sits in a's slot; a ↔ b form a loop that must be cut without freeing x.
    const { recipe } = v({
      nodes: [
        { id: 'x', family: 'mug' },
        { id: 'a', family: 'shelf', slots: { s: ['x', 'b'] } },
        { id: 'b', family: 'shelf', slots: { s: ['a'] } },
      ],
    });
    expect(recipe.nodes[0]!.at).toBeUndefined();
  });

  it('sorts show cues and drops cues for missing nodes', () => {
    const { recipe } = v({
      nodes: [{ id: 'k', family: 'teapot' }],
      show: [
        { t: 3, node: 'k', do: 'whistle' },
        { t: 1, node: 'k', do: 'steam' },
        { t: 2, node: 'zz', do: 'flash' },
        { t: 99, node: 'k', do: 'BAD ACTION' },
      ],
    });
    expect(recipe.show).toEqual([
      { t: 1, node: 'k', do: 'steam' },
      { t: 3, node: 'k', do: 'whistle' },
    ]);
  });
});

describe('registry', () => {
  afterEach(() => resetRegistry());

  it('lets a site add its own ids, which the validator then accepts', () => {
    expect(isKnown('families', 'hot-air-balloon')).toBe(false);
    const added = register({ families: ['hot-air-balloon', 'Bad Id', 'tree'] });
    expect(added.families).toEqual(['hot-air-balloon']);
    expect(ids('families')).toContain('hot-air-balloon');
    const { recipe } = v({ nodes: [{ id: 'h', family: 'hot-air-balloon' }] });
    expect(recipe.nodes).toHaveLength(1);
  });

  it('resets to the built-in catalogue', () => {
    register({ motions: ['wobble'] });
    resetRegistry();
    expect(isKnown('motions', 'wobble')).toBe(false);
  });
});

describe('validatePlanet: K4 placement rules', () => {
  const node = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    family: 'crate',
    params: {},
    at: [0.5, 0.5],
    rot: 0,
    scale: 1,
    colors: {},
    motion: [],
    slots: {},
    ...extra,
  });
  const planet = (nodes: unknown[], more: Record<string, unknown> = {}) => ({
    ...defaultPlanet(3),
    nodes,
    ...more,
  });

  it('keeps at most three objects in one surface cell, first come first kept', () => {
    const nodes = Array.from({ length: 400 }, (_, i) => node(`n${i + 1}`));
    const { recipe, warnings } = v(planet(nodes));
    expect(recipe.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('slot children and pipes do not count towards the cell cap', () => {
    const nodes = [
      node('n1', { slots: { top: ['n4'] } }),
      node('n2'),
      node('n3', { family: 'tower', at: [0.5, 0.5] }),
      node('n4', { at: undefined }),
      node('n5', { family: 'pipe', at: undefined, link: ['n1', 'n2'] }),
    ];
    const { recipe } = v(planet(nodes));
    expect(recipe.nodes.map((n) => n.id).sort()).toEqual(['n1', 'n2', 'n3', 'n4', 'n5']);
  });

  it('drops stacks deeper than four levels (with everything above)', () => {
    const nodes = Array.from({ length: 7 }, (_, i) =>
      node(
        `n${i + 1}`,
        i === 0 ? { slots: { top: ['n2'] } } : { at: undefined, slots: i < 6 ? { top: [`n${i + 2}`] } : {} },
      ),
    );
    const { recipe, warnings } = v(planet(nodes));
    expect(recipe.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5']);
    expect(recipe.nodes.find((n) => n.id === 'n5')!.slots).toEqual({});
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('checks connectors: live distinct ends on the surface, one per pair, at most four per end', () => {
    const ends = Array.from({ length: 6 }, (_, i) =>
      node(`e${i}`, { family: 'house', at: [0.1 + i * 0.1, 0.5] }),
    );
    const pipe = (id: string, link: unknown) => node(id, { family: 'pipe', at: undefined, link });
    const nodes = [
      ...ends,
      pipe('p1', ['e0', 'e1']),
      pipe('p2', ['e1', 'e0']), // same pair again
      pipe('p3', ['e0', 'e0']), // to itself
      pipe('p4', ['e0', 'ghost']), // missing end
      pipe('p5', ['e0', 'p1']), // to a pipe
      pipe('p6', ['e0', 'e2']),
      pipe('p7', ['e0', 'e3']),
      pipe('p8', ['e0', 'e4']),
      pipe('p9', ['e0', 'e5']), // fifth at e0
      pipe('p10', 'e1'), // not a pair
    ];
    const { recipe } = v(planet(nodes));
    const kept = recipe.nodes.filter((n) => n.link).map((n) => n.id);
    expect(kept).toEqual(['p1', 'p6', 'p7', 'p8']);
    for (const n of recipe.nodes.filter((x) => x.link)) expect(n.at).toBeUndefined();
  });

  it('clamps scale to 0.5..2 and keeps the kept flag only when true', () => {
    const { recipe } = v(
      planet([
        node('n1', { scale: 9, kept: true }),
        node('n2', { at: [0.2, 0.5], scale: 0.01, kept: 'yes' }),
      ]),
    );
    expect(recipe.nodes.map((n) => n.scale)).toEqual([LIMITS.scaleMax, LIMITS.scaleMin]);
    expect(recipe.nodes[0]!.kept).toBe(true);
    expect('kept' in recipe.nodes[1]!).toBe(false);
  });

  it('moving objects and show cues share one limit of 60 animated objects', () => {
    const nodes = Array.from({ length: 80 }, (_, i) =>
      node(`n${i + 1}`, {
        at: [(i * 0.618034) % 1, 0.1 + ((i * 0.381966) % 1) * 0.8],
        motion: i < 50 ? ['bob'] : [],
      }),
    );
    const show = Array.from({ length: 30 }, (_, i) => ({ t: i * 0.3, node: `n${51 + i}`, do: 'jump' }));
    const { recipe } = v(planet(nodes, { show }));
    const animated = new Set([
      ...recipe.nodes.filter((n) => n.motion.length).map((n) => n.id),
      ...recipe.show.map((c) => c.node),
    ]);
    expect(animated.size).toBe(LIMITS.movingNodes);
    expect(recipe.show).toHaveLength(10);
  });
});
