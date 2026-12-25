/**
 * What the mixer and the editor know about the pack's families. `FIT` was measured on the built
 * objects in every style (largest reach, foot, height and triangle count at size 1, with a small
 * margin) and is tested as an upper bound, like the kit's own families.
 */
import type { FamilySpec, ParamSpec, Params, SlotSpec } from '../../mixer/families';
import { FLAVOURS } from './parts';
import { PICNIC, TABLE_R, TABLE_TOP } from './sizes';
import { FIT, type Fit } from './fit';

const n = (p: Params, key: string) => p[key] as number;

const flavours: ParamSpec = { key: 'flavour', kind: 'choice', options: [...FLAVOURS] };
const size = (min: number, max: number): ParamSpec => ({ key: 'size', kind: 'float', min, max });
const count = (key: string, min: number, max: number): ParamSpec => ({ key, kind: 'int', min, max });
const flag = (key: string, p: number): ParamSpec => ({ key, kind: 'bool', p });
const choice = (key: string, ...options: string[]): ParamSpec => ({ key, kind: 'choice', options });

interface Extra {
  /** The parameter whose value picks the line of `FIT` (a train's length, a cake's tiers). */
  by?: string;
  small?: boolean;
  creature?: 'walk';
  slots?: (p: Params) => SlotSpec[];
}

function spec(id: string, params: ParamSpec[], x: Extra = {}): FamilySpec {
  const fit = (p: Params): Fit => FIT[x.by ? `${id}:${String(p[x.by])}` : id]!;
  return {
    id,
    params,
    footprint: (p) => fit(p).reach * n(p, 'size') + 0.0004,
    base: (p) => Math.min(fit(p).foot, fit(p).reach) * n(p, 'size') + 0.0002,
    height: (p) => fit(p).height * n(p, 'size') + 0.0002,
    cost: (p) => fit(p).cost,
    ...(x.small ? { small: true } : {}),
    ...(x.creature ? { creature: x.creature } : {}),
    ...(x.slots ? { slots: x.slots } : {}),
  };
}

const HOUSE = size(0.9, 1.1);
const THING = size(0.85, 1.15);
const BIT = size(0.9, 1.1);
const FRIEND = size(0.95, 1.15);

/** The specs by family id, in catalogue order. */
export const SPECS: FamilySpec[] = [
  // houses
  spec('cake-house', [HOUSE, count('tiers', 1, 3)], { by: 'tiers' }),
  spec('ice-cream-tower', [HOUSE, count('scoops', 1, 3)], { by: 'scoops' }),
  spec('gingerbread-house', [HOUSE, flag('chimney', 0.7)], { by: 'chimney' }),
  spec('mushroom-house', [HOUSE, flavours]),
  spec('toy-castle', [HOUSE, flag('keep', 0.6)], { by: 'keep' }),
  spec('block-tower', [HOUSE, count('levels', 2, 4)], { by: 'levels' }),
  // along the streets
  spec('candy-cane', [THING, flavours, flag('bow', 0.5)], { by: 'bow' }),
  spec('lollipop', [THING, flavours]),
  spec('donut', [THING, flavours]),
  spec('gumdrop', [THING, flavours]),
  spec('milk-carton', [THING, flavours]),
  spec('crayon', [THING, flavours]),
  spec('rainbow', [THING, count('bands', 3, 5)], { by: 'bands' }),
  spec('heart-tree', [THING, flavours]),
  spec('star-lamp', [THING, flag('bunting', 0.5)], { by: 'bunting' }),
  // small things: they fit on tables, shelves, sills and lids
  spec('cupcake', [BIT, flavours], { small: true }),
  spec('macarons', [BIT, count('count', 2, 4)], { small: true, by: 'count' }),
  spec('cookie-jar', [BIT, flavours], { small: true }),
  spec('block', [BIT, flavours, choice('shape', 'heart', 'star')], { small: true }),
  spec('ball', [BIT, flavours], { small: true }),
  spec('teddy', [BIT, flavours, flag('bow', 0.6)], { small: true }),
  spec('spinning-top', [BIT, flavours], { small: true }),
  spec('rubber-duck', [BIT, flavours], { small: true }),
  spec('snow-globe', [BIT, flavours, choice('inside', 'house', 'tree')], { small: true }),
  // toys
  spec('rocking-horse', [THING, flavours]),
  spec('toy-train', [THING, count('wagons', 1, 3)], { by: 'wagons' }),
  spec('carousel', [size(0.95, 1.1), count('horses', 4, 6)], { by: 'horses' }),
  spec('pinwheel', [THING, count('blades', 4, 6)], { by: 'blades' }),
  spec('balloon-dog', [THING, flavours]),
  spec('toy-drum', [THING, flavours]),
  // things to put things on
  spec('toadstool-table', [THING, flavours], {
    slots: (p) => {
      const k = n(p, 'size');
      const gap = TABLE_R * 0.66 * k;
      return [
        {
          name: 'top',
          at: [-gap, TABLE_TOP * k, 0],
          step: [gap, 0, 0],
          capacity: 3,
          maxFootprint: gap / 2,
          seat: gap / 2 - 0.0002,
        },
      ];
    },
  }),
  spec('picnic-blanket', [THING, flavours], {
    slots: (p) => {
      const k = n(p, 'size');
      const gap = PICNIC * 0.9 * k;
      return [-1, 1].map((s) => ({
        name: s < 0 ? 'back' : 'front',
        at: [-gap / 2, 0.0044 * k, (s * gap) / 2] as [number, number, number],
        step: [gap, 0, 0] as [number, number, number],
        capacity: 2,
        maxFootprint: gap / 2,
        seat: gap / 2 - 0.0002,
      }));
    },
  }),
  spec('presents', [THING, flavours, count('count', 1, 3)], { by: 'count' }),
  spec('cloud', [THING, flag('face', 0.7)], { by: 'face' }),
  // friends
  spec('bunny', [FRIEND, choice('coat', 'white', 'brown', 'grey'), choice('ears', 'up', 'floppy')], {
    creature: 'walk',
  }),
  spec('bear', [FRIEND, choice('coat', 'honey', 'cocoa', 'white')], { creature: 'walk' }),
  spec('piglet', [FRIEND], { creature: 'walk' }),
  spec('lamb', [FRIEND, choice('coat', 'cream', 'black')], { creature: 'walk' }),
  spec('hedgehog', [FRIEND], { creature: 'walk', small: true }),
  spec('turtle', [FRIEND, choice('coat', 'green', 'blue')], { creature: 'walk', small: true }),
  spec('duckling', [FRIEND], { creature: 'walk', small: true }),
  spec('penguin', [FRIEND, choice('coat', 'navy', 'sky')], { creature: 'walk' }),
];
