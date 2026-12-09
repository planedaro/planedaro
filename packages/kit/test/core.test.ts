import { describe, expect, it } from 'vitest';
import { RECIPE_VERSION, VERSION } from '../src/core/index';
import pkg from '../package.json';

describe('core skeleton', () => {
  it('exposes a version that matches package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });

  it('targets recipe schema v2', () => {
    expect(RECIPE_VERSION).toBe(2);
  });
});
