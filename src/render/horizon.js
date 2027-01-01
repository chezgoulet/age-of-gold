// What a captain on foot cannot see: islands with a hill in front of them.

/**
 * Is an island hidden behind the ground of the town? `eye` and `isle` are in the town's own metres;
 * `isle.r` is how wide it is and `isle.top` how high, trees and all. Every line of sight must be shut.
 */
export function behindHills(heightAt, eye, isle, reach = 420) {
  const d = Math.hypot(isle.x - eye.x, isle.z - eye.z); if (d < isle.r + reach) return false;
  const ux = (isle.x - eye.x) / d, uz = (isle.z - eye.z) / d;
  for (const side of [-1, -0.5, 0, 0.5, 1]) {
    const tx = isle.x - uz * isle.r * side - eye.x, tz = isle.z + ux * isle.r * side - eye.z, far = Math.hypot(tx, tz), rise = (isle.top - eye.y) / (far - isle.r); let shut = false;
    for (let s = 12; s < reach && !shut; s += 12) shut = heightAt(eye.x + (tx / far) * s, eye.z + (tz / far) * s) > eye.y + rise * s + 1;
    if (!shut) return false;
  }
  return true;
}
