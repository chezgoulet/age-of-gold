// How a hull sits on the sea. She is cut into upright columns, each as deep as
// her bottom is there; every column is lifted by the water it displaces, and
// weight, lift, wind and turning together heave, pitch and roll her. Nothing
// here moves on a clock: on flat water she lies still.
//
// Angles are the renderer's: +heel lifts the starboard side, +pitch puts the bow down.
import { clamp } from '../core/rng.js';

const G = 9.81, ROWS = 7, SIDES = 3, STEP = 1 / 60;

/** The hull as columns: where each stands, how deep it reaches below the waterline, and how much water a metre of it moves. */
export function hullCells(cls, rows = ROWS) {
  const L = cls.length * 0.92, B = cls.beam, D = cls.draft, out = [];
  for (let r = 0; r < rows; r++) {
    const s = ((r + 0.5) / rows) * 2 - 1, half = (B / 2) * (1 - 0.8 * Math.abs(s) ** 2.6), keel = D * (1 - 0.3 * Math.abs(s) ** 3); // fine at the ends, full amidships
    for (let c = 0; c < SIDES; c++) {
      const side = c - (SIDES - 1) / 2; // the bilges turn up either side of the keel
      out.push({ fwd: s * L / 2, side: side * half * 2 / SIDES, deep: keel * (side ? 0.8 : 1), area: (L / rows) * (half * 2 / SIDES) });
    }
  }
  return out;
}

export class HullFloat {
  /** `rest` is where the model's origin lies against flat water, metres below it. */
  constructor(cls, { rest = cls.draft * 0.12, rows = ROWS } = {}) {
    this.y = this.vy = this.heel = this.heelV = this.pitch = this.pitchV = 0; this.afloat = false; this.fit(cls, { rest, rows });
  }
  fit(cls, { rest = cls.draft * 0.12, rows = ROWS } = {}) {
    this.cls = cls; this.rest = rest; this.cells = hullCells(cls, rows); this.mass = this.cells.reduce((m, c) => m + c.area * c.deep, 0);
    this.kRoll = (cls.beam * 0.4) ** 2; this.kPitch = (cls.length * 0.25) ** 2; this.low = rest - cls.draft * 0.15; this.water = new Float64Array(this.cells.length);
    // Stiffness against rolling, for the damping: what a small heel gives back.
    this.stiff = Math.sqrt(Math.max(0.05, G * this.cells.reduce((k, c) => k + c.area * c.side * c.side, 0) / this.mass - G * cls.draft * 0.25) / this.kRoll);
    this.heave = Math.sqrt(G * this.cells.reduce((k, c) => k + c.area, 0) / this.mass);
  }
  /** `level(x, z)` is the sea's height. `lean` is the heel wind and helm would hold her at; `flood` 0..1 is water in the hold; `list` which side it came in. */
  update(dt, x, z, heading, level, { lean = 0, flood = 0, list = 1 } = {}) {
    if (!(dt > 0)) return this;
    const sin = Math.sin(heading), cos = Math.cos(heading), n = this.cells.length; let mean = 0;
    for (let i = 0; i < n; i++) { const c = this.cells[i]; mean += this.water[i] = level(x + sin * c.fwd + cos * c.side, z + cos * c.fwd - sin * c.side) || 0; }
    mean /= n;
    if (!this.afloat || Math.abs(this.y + this.rest - mean) > this.cls.draft + 6) { this.afloat = true; this.y = mean - this.rest; this.vy = 0; } // launched, or carried somewhere else
    const mass = this.mass * (1 + 0.32 * flood), steps = clamp(Math.ceil(dt / STEP), 1, 8), h = Math.min(dt / steps, STEP * 1.6), want = lean + list * 0.07 * flood * flood;
    for (let k = 0; k < steps; k++) {
      const sh = Math.sin(this.heel), ch = Math.cos(this.heel), sp = Math.sin(this.pitch), cp = Math.cos(this.pitch); let lift = 0, roll = 0, trim = 0;
      for (let i = 0; i < n; i++) {
        const c = this.cells[i], foot = this.rest - c.deep, bottom = this.y + (c.side * sh + foot * ch) * cp - c.fwd * sp, wet = clamp(this.water[i] - bottom, 0, c.deep * 2.2), f = c.area * wet, centre = foot + wet / 2 - this.low;
        lift += f; roll += f * (c.side * ch - centre * sh); trim -= f * (c.fwd * cp + centre * sp);
      }
      const g = G / mass, w = this.stiff; const tilt = Math.abs(this.heel), over = tilt > 0.2 ? Math.sign(this.heel) * (tilt - 0.2) : 0; // past eleven degrees her topsides go in and push back
      this.vy += (g * lift - G - this.vy * this.heave * 0.7) * h;
      this.heelV += (g * roll / this.kRoll + want * w * w - over * w * w * 2.6 - this.heelV * w * (0.6 + 2.2 * Math.abs(over))) * h;
      this.pitchV += (g * trim / this.kPitch - this.pitchV * this.heave * 0.9) * h;
      this.y += this.vy * h; this.heel = clamp(this.heel + this.heelV * h, -0.6, 0.6); this.pitch = clamp(this.pitch + this.pitchV * h, -0.4, 0.4);
    }
    return this;
  }
}

/** The heel a wind holds her at: away from it, most on the beam. `canvas` 0..1 is the sail that draws. */
export function windLean(heading, windFrom, speed, canvas) { return -Math.sin(heading - windFrom) * 0.1 * canvas * clamp(speed / 14, 0, 1.3) ** 2; } // past a stiff breeze they shorten sail
/** She leans out of a turn. */
export function turnLean(rudder, way) { return clamp(rudder * way * 0.005, -0.06, 0.06); }

/** Set another captain's ship on the water: `vis` is her model, `e` where she is and what state she is in. */
export function ride(vis, cls, e, dt, ocean, weather, canvas = 0.85) {
  const f = (vis.float ||= new HullFloat(cls.length ? cls : { length: 20, beam: 5, draft: 1.5 }, { rows: 5 })), heading = e.heading || 0;
  const turn = vis.lastHeading == null || !(dt > 0) ? 0 : Math.atan2(Math.sin(heading - vis.lastHeading), Math.cos(heading - vis.lastHeading)) / dt; vis.lastHeading = heading;
  f.update(dt, e.x, e.z, heading, (x, z) => ocean.sampleHeight(x, z), { lean: windLean(heading, weather.windDir, weather.windSpeed, canvas * (e.sails ?? 1)) + turnLean(clamp(turn / 0.2, -1, 1), e.speed || 0), flood: 1 - clamp((e.hull ?? 1) / Math.max(1, e.hullMax || e.hull || 1), 0, 1), list: (e.id ?? 0) % 2 ? 1 : -1 });
  vis.root.position.set(e.x, f.y, e.z); vis.root.rotation.set(f.pitch, heading, f.heel);
}
/** Something small enough to lie on the water as the water lies: a cask, a skiff, a man. Its height, and the slope under it. */
export function lie(level, x, z, yaw = 0, reach = 1) {
  const s = Math.sin(yaw) * reach, c = Math.cos(yaw) * reach, bow = level(x + s, z + c) || 0, aft = level(x - s, z - c) || 0, right = level(x + c, z - s) || 0, left = level(x - c, z + s) || 0;
  return { y: (bow + aft + right + left) / 4, pitch: Math.atan2(aft - bow, 2 * reach), heel: Math.atan2(right - left, 2 * reach) };
}
