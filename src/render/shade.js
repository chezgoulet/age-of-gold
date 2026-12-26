// Who casts a shadow into which layer. The engine draws every caster into every layer of the cascaded map; most of
// them, a street away or behind the captain, fall wholly outside the sharp near one.

/** Whether a box about (x, y, z), with half sizes ex, ey, ez, falls anywhere on a layer whose view and projection is `m`. */
export function falls(m, x, y, z, ex, ey, ez) {
  const u = m[0] * x + m[4] * y + m[8] * z + m[12], v = m[1] * x + m[5] * y + m[9] * z + m[13];
  return Math.abs(u) <= 1 + Math.abs(m[0]) * ex + Math.abs(m[4]) * ey + Math.abs(m[8]) * ez && Math.abs(v) <= 1 + Math.abs(m[1]) * ex + Math.abs(m[5]) * ey + Math.abs(m[9]) * ez;
}

const SLACK = 1.5; // metres: a cloak in the wind, an arm flung out, a palm in a gale
/** Sorts the casters by layer, for a shadow map's getCustomRenderList. Depth is left alone: what stands nearer the sun than the layer still shades it. */
export function sortCasters(generator) {
  const lists = [];
  return (layer, all, n) => {
    const M = generator.getCascadeTransformMatrix?.(layer)?.m; if (!M || !M[15] || !all) return null; const out = (lists[layer] ||= []); out.length = 0;
    for (let i = 0; i < n; i++) {
      const c = all[i]; if (!c || !c.isEnabled()) continue; const s = c.gaSpan; // crowds say where they stand: x0, x1, y0, y1, z0, z1
      if (s) { if (!falls(M, (s[0] + s[1]) / 2, (s[2] + s[3]) / 2, (s[4] + s[5]) / 2, (s[1] - s[0]) / 2 + SLACK, (s[3] - s[2]) / 2 + 2.5, (s[5] - s[4]) / 2 + SLACK)) continue; }
      else if (!c.hasThinInstances || c.gaFlora) { const b = c.getBoundingInfo().boundingBox, o = b.centerWorld, e = b.extendSizeWorld; if (!falls(M, o.x, o.y, o.z, e.x + SLACK, e.y + SLACK, e.z + SLACK)) continue; }
      out.push(c);
    }
    return out;
  };
}
