import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

describe('WebGPU derivatives', () => {
  it('lets the people\'s shader take them in a branch even where nothing casts a shadow', () => {
    const s = fs.readFileSync('src/render/people.js', 'utf8'), wgsl = s.slice(s.indexOf('=== ShaderLanguage.WGSL ? { CUSTOM_FRAGMENT_DEFINITIONS'));
    expect(wgsl.slice(0, 120)).toContain('${Constants.DISABLEUA}');
  });
});
