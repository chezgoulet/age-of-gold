// Passing the time of day, face to face. When the captain speaks to somebody the
// eye comes in from its place behind him to a three-quarter portrait, as a painter
// would set it, and goes back the moment he turns away.
import { Matrix, Vector3 } from '@babylonjs/core';
import { portraitLight } from '../render/people.js';

const REACH = 1.28, LENS = 0.56, TURNS = [0.56, -0.56, 0.95, -0.95, 0.25, -0.25];
const nearLine = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z); };

/** Where the eye goes: a little to one side of the line between the two, clear of the captain, of bystanders and of walls. All in one ground plane. */
export function portrait(face, captain, { others = [], solid = () => false, side = 1 } = {}) {
  const to = Math.atan2(captain.x - face.x, captain.z - face.z); let best = null, least = Infinity;
  for (const [i, turn] of TURNS.entries()) for (const reach of [REACH, REACH * 0.8]) {
    const a = to + turn * side, eye = { x: face.x + Math.sin(a) * reach, z: face.z + Math.cos(a) * reach };
    let cost = i * 0.12 + (reach < REACH ? 0.3 : 0);
    cost += Math.max(0, 0.5 - nearLine(captain, eye, face)) * 8; for (const o of others) cost += Math.max(0, 0.5 - nearLine(o, eye, face)) * 6;
    for (const k of [0.35, 0.7, 1]) if (solid(face.x + (eye.x - face.x) * k, face.z + (eye.z - face.z) * k)) cost += 5;
    if (cost < least) { least = cost; best = { ...eye, turn: turn * side, reach }; }
  }
  return best;
}

/** Indoors: the head and shoulders of whoever keeps the place, a quarter of the way across, on the side the eye came from. */
export function hostShot(c, from, fov, aspect, reach = 1.75, across = 0.46) {
  const node = c.headMatrix ? null : (c._skull ||= c.root.getDescendants(false).find((n) => /(^|_)Head$/.test(n.name))), r = c.root.getAbsolutePosition(), head = c.headMatrix ? c.headMatrix(new Matrix()).getTranslation() : node ? node.getAbsolutePosition().clone() : new Vector3(r.x, r.y + 1.6, r.z); head.y += 0.07;
  const dx = from.x - head.x, dz = from.z - head.z, l = Math.hypot(dx, dz) || 1, eye = new Vector3(head.x + dx / l * reach, head.y + 0.04, head.z + dz / l * reach), turn = Math.atan(across * Math.tan(fov / 2) * aspect), a = Math.atan2(-dx, -dz) + turn;
  return { head, eye, at: new Vector3(eye.x + Math.sin(a) * reach, head.y - 0.2, eye.z + Math.cos(a) * reach) };
}

export class Converse {
  constructor(game) { this.g = game; this.k = 0; this.soul = null; this.base = null; }
  get on() { return !!this.soul; }
  /** Turn to somebody. The town's own clock says how long the line lasts. */
  begin(soul) {
    const g = this.g; if (g.portVisual?.isDisposed) return; if (this.soul === soul) { this.linger = 1.2; return; }
    const life = g.portVisual.life, layout = g.portVisual.layout, c = g.charPos, others = life.agents.filter((a) => a !== soul && !a.inside && Math.hypot(a.x - soul.x, a.z - soul.z) < 3);
    const solid = (x, z) => (layout.buildings || []).some((b) => !b.open && Math.abs(x - b.x) < b.w / 2 + 0.3 && Math.abs(z - b.z) < b.d / 2 + 0.3);
    const yaw = g.cameraYaw || 0, side = Math.sin(Math.atan2(c.x - soul.x, c.z - soul.z) - (yaw + Math.PI)) > 0 ? -1 : 1; // come in from the side the eye is already on
    this.end(); document.body.classList.add('conversing');
    this.face = soul.character.face; if (this.face) this.face.mood = /scoundrel|pickpocket|guard|soldier/.test(soul.role) ? 0.12 : 0.42; // most people are glad to be asked
    this.soul = soul; this.eye = portrait(soul, c, { others, solid, side }); this.from = { x: c.x, z: c.z }; this.linger = 1.2; this.head = null;
  }
  /** Words for a story told across a dialogue box: the lips move with them. */
  tell(text) { this.soul?.character.face?.say(text); }
  end() { if (this.soul) this.soul.facing = null; if (this.face) this.face.mood = 0; this.face = null; this.soul = null; document.body.classList.remove('conversing'); }
  /** The captain turns away: any step does it, or the other party leaving. */
  _attend(dt, talking) {
    const g = this.g, a = this.soul, life = g.portVisual?.life; if (!a) return;
    if (g.mode !== 'port' || !life || a.inside || a.mode === 'flee' || g.portCombat?.drawn !== 'none' || Math.hypot(a.x - g.charPos.x, a.z - g.charPos.z) > 3.4 || Math.hypot(this.from.x - g.charPos.x, this.from.z - g.charPos.z) > 0.35) { this.end(); return; }
    if (talking || life.speech.some((s) => s.agent === a)) this.linger = 1.2; else if ((this.linger -= dt) <= 0) { this.end(); return; }
    a.left = Math.max(a.left || 0, 1.5); a.quiet = Math.max(a.quiet || 0, 4); // nobody walks off in the middle of a word
    a.facing = Math.atan2(this.eye.x * 0.8 + g.charPos.x * 0.2 - a.x, this.eye.z * 0.8 + g.charPos.z * 0.2 - a.z); if (talking && a.character.state !== 'talk') a.character.setState('talk');
  }
  /** Last word on the camera each frame. `fresh` says the ordinary camera has just been set. */
  apply(dt, fresh, talking) {
    this._attend(dt, talking); const g = this.g, cam = g.camera, aim = this.on ? 1 : 0;
    if (g.mode !== 'port' || g.freeCamera) { this._restore(); this.k = 0; return; }
    if (this.k <= 0 && !aim) { this._restore(); return; }
    if (this.base === null) this.base = { fov: cam.fov, limit: cam.lowerRadiusLimit, near: cam.minZ };
    if (fresh || !this.base.target) Object.assign(this.base, { target: cam.target.clone(), alpha: cam.alpha, beta: cam.beta, radius: cam.radius });
    this.k = g.settings?.data?.reduceMotion ? aim : Math.max(0, Math.min(1, this.k + (aim ? dt / 0.75 : -dt / 0.5)));
    const b = this.base, e = this.k * this.k * (3 - 2 * this.k), o = g.portVisual?.root.getAbsolutePosition();
    if (this.soul && o) {
      const m = this.soul.character.headMatrix?.(this._m ||= new Matrix()), h = m ? m.getTranslation() : new Vector3(o.x + this.soul.x, o.y + (this.soul.floor || 0) + 1.55, o.z + this.soul.z); h.y += 0.075;
      this.head = this.head ? Vector3.Lerp(this.head, h, Math.min(1, dt * 5)) : h; // breathe with them, do not bob with them
      const x = o.x + this.eye.x, z = o.z + this.eye.z, dx = h.x - x, dz = h.z - z, l = Math.hypot(dx, dz) || 1;
      this.shot = { eye: new Vector3(x, this.head.y + 0.035, z), at: new Vector3(this.head.x - dz / l * 0.1 * Math.sign(this.eye.turn), this.head.y - 0.075, this.head.z + dx / l * 0.1 * Math.sign(this.eye.turn)) };
    }
    if (!this.shot) return; if (this.head) { portraitLight[0] = this.head.x; portraitLight[1] = this.head.y; portraitLight[2] = this.head.z; } portraitLight[3] = e;
    const s = Math.sin(b.beta), eye0 = new Vector3(b.target.x + b.radius * Math.cos(b.alpha) * s, b.target.y + b.radius * Math.cos(b.beta), b.target.z + b.radius * Math.sin(b.alpha) * s), eye = Vector3.Lerp(eye0, this.shot.eye, e);
    const d0 = b.target.subtract(eye0).normalize(), d1 = this.shot.at.subtract(this.shot.eye), r1 = d1.length(), dir = Vector3.Lerp(d0, d1.scale(1 / r1), e).normalize(), r = b.radius + (r1 - b.radius) * e;
    cam.lowerRadiusLimit = 0.4; cam.minZ = 0.4; /* first person's near plane is too coarse for eyelids */ cam.fov = b.fov + (LENS - b.fov) * e; cam.target = eye.add(dir.scale(r)); cam.radius = r; cam.alpha = Math.atan2(-dir.z, -dir.x); cam.beta = Math.acos(Math.max(-1, Math.min(1, -dir.y)));
    // The captain's own hat does not belong in the picture.
    const p = g.playerChar?.root?.getAbsolutePosition?.(), close = p && Math.hypot(p.x - eye.x, p.z - eye.z) < 0.95; if (close !== this._hid && g.portView !== 'first') { this._hid = close; for (const q of g.playerChar.root.getChildMeshes()) q.visibility = close ? 0 : 1; }
  }
  _restore() {
    portraitLight[3] = 0;
    if (this._hid) { this._hid = false; for (const q of this.g.playerChar?.root?.getChildMeshes?.() || []) q.visibility = 1; }
    if (!this.base) return; const cam = this.g.camera; cam.fov = this.base.fov; cam.lowerRadiusLimit = this.base.limit; cam.minZ = this.base.near; this.base = this.shot = null;
  }
}
