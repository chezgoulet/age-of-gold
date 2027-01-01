// Long builds are written as generators that yield where they may be interrupted.
/** Run one to the end now. */
export function finish(steps) { let s; do s = steps.next(); while (!s.done); return s.value; }
/** Run one for so many milliseconds. Returns the last step; look at `done`. */
export function advance(steps, ms) { const end = performance.now() + ms; let s; do s = steps.next(); while (!s.done && performance.now() < end); return s; }
