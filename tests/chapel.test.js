import { expect, it } from 'vitest';
import { reformed } from '../src/sim/towns.js';
import { bareheaded, parsonLook } from '../src/render/people.js';
import { roomFor } from '../src/render/rooms.js';

it('keeps a plain church in English and Dutch towns and an altar in the rest', () => {
  const at = (owner, type = 'port') => ({ id: 'x', owner, type });
  for (const o of ['England', 'Netherlands']) { expect(reformed(at(o))).toBe(true); expect(roomFor('church', at(o))).toBe('chapel'); }
  for (const o of ['Spain', 'France', 'Pirate']) expect(roomFor('church', at(o))).toBe('church');
  expect(roomFor('governor', at('England', 'mission'))).toBe('church'); expect(roomFor('church', at('Native'))).toBe(null);
});

it('never sends a parson into his pulpit with a hat on', () => {
  for (const id of ['port_royale', 'curacao', 'barbados', 'eleuthera', 'st_eustatius', 'nevis']) { const l = parsonLook({ id }); expect(bareheaded(l.person, l.name)).toBe(true); expect(parsonLook({ id }).name).toBe(l.name); }
});
