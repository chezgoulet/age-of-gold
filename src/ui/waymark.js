// A small gold mark over the place the quartermaster is talking about, held to the edge of the glass when it is behind you.
import { Vector3, Matrix } from '@babylonjs/core';

export class Waymark {
  constructor(hud) { this.n = document.createElement('div'); this.n.id = 'waymark'; this.n.className = 'off'; this.n.innerHTML = '<i></i><b></b><span></span>'; hud.appendChild(this.n); [this.arrow, this.name, this.dist] = this.n.children; }
  /** `goal`: { x, y, z, label } in the world. `from`: where the captain is. */
  update(goal, from, scene, camera) {
    if (this.off !== !goal) { this.off = !goal; this.n.classList.toggle('off', !goal); } if (!goal) return;
    const eng = scene.getEngine(), W = eng.getRenderWidth(), H = eng.getRenderHeight(), at = new Vector3(goal.x, goal.y ?? 0, goal.z), view = Vector3.TransformCoordinates(at, camera.getViewMatrix());
    const q = Vector3.Project(at, Matrix.IdentityReadOnly, scene.getTransformMatrix(), camera.viewport.toGlobal(W, H)); let x = q.x / W, y = q.y / H;
    const behind = view.z < 0.1; if (behind) { x = view.x >= 0 ? 1.5 : -0.5; y = 0.5; }
    const cx = Math.min(0.8, Math.max(0.2, x)), cy = Math.min(0.62, Math.max(0.2, y)), edge = behind || x !== cx;
    this.n.style.transform = `translate(${(cx * 100).toFixed(2)}vw,${(cy * 100).toFixed(2)}vh) translate(-50%,-100%)`;
    this.arrow.style.transform = edge ? `rotate(${x < cx ? 90 : -90}deg)` : '';
    if (this._label !== goal.label) { this._label = goal.label; this.name.textContent = goal.label; }
    const d = (goal.d ?? Math.hypot(goal.x - from.x, goal.z - from.z)) * 1.09, n = d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 50) * 50; if (n !== this._n) { this._n = n; this.dist.textContent = `${n} yards off`; }
  }
}
