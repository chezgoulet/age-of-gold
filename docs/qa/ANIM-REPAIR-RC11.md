# Animation repair candidate — rc.11 salvage evidence record

**Status: reviewable candidate, NOT a passed gate.** No tag, site preview, trailer or
remote branch was changed. The animation gate requires a person to watch normal-input
motion; that review and the 60 fps capture target are still open (see Known gaps).

## Baseline and candidate

- Baseline tag: `v1.0.0-rc.9` (`f065e96`), built in a detached worktree.
- Base branch: `feat/rc11-salvage` at `ce5bfa4`.
- Candidate: `feat/anim-repair` rebased from `7619216` onto `ce5bfa4`, 5 commits:
  - `e32c3dd` Clear hanging captured arms from the torso and coat
  - `cef0917` Level captured gait ground contact and run/sprint knee reach
  - `0599b4c` Keep fencing wrists neutral, ground duels, and frame deck duels at scale
  - `a30ab49` Add anatomical and continuity guards for character animation
  - `eec7d7c` Fix lunge thrusts, tame defeat wrists, and ground the brisk walk
- `feat/rc11-anim` carries these commits plus this evidence record. The
  `game.js`/`shipsPhoto.js` deck-duel framing hunks in the original branch were already
  present in `feat/rc11-salvage` (`ce5bfa4`), so the rebase kept the salvage versions;
  `0599b4c` carries the remaining `cuts.js`/`stance.js` changes.

## Changed subsystems

- **Idle / arm-torso clearance:** `src/render/motion.js` (`ARM_CLEAR`, `GROUND_LIFT`) clears
  hanging captured arms in idle and walk clips.
- **Locomotion:** `src/render/motion.js` (`LEVEL` reach/sole, ground contact),
  `src/render/people.js` (`STRIDE` run/sprint), `public/assets/motion/motion.json`
  (brisk-walk capture grounding).
- **Duels / stance:** `src/render/cuts.js` (`WRIST_LIMITS`, `wristAngles`, `tameWrist`,
  `tameClipWrists` on `Death01`, guard-built lunge thrusts for `Cut_Down`/`Cut_*`) and
  `src/render/stance.js` (`STANCE_LIFT`).
- **Guards:** `tests/animation.test.js` + `tests/lib/animation.js` (wrist limits/no flips,
  hinge ranges, torso/coat clearance, boot plants/no stretch, stride/stance/swing,
  loop symmetry, lunge thrust, deck-duel framing, and hashes proving existing animation
  test files were not weakened).

## Commands and results

Run on the candidate after rebase:

| Command | Result |
| --- | --- |
| `npm test` | **PASS** — 141 test files, 1113 tests passed (exit 0, 264s) |
| `npm run build` | **PASS** — production bundle built (exit 0) |
| `REAL_GPU=1 xvfb-run -a npm run gauntlet` | **PASS** — 31 checks, 0 failures, 0 console errors (exit 0) |
| `REAL_GPU=1 xvfb-run -a npm run smoke` | **PASS** — 25 checks, 0 failures, 0 console errors (exit 0) |

`REAL_GPU=1` uses the card (AMD Radeon RX 590, WebGPU/Vulkan) as documented in
`docs/QA.md`; the default SwiftShader run in this shared container crashed Chromium
(`Target crashed`) / timed out during boot, not a game assertion failure. Logs:
`/tmp/opencode/{npm-test,gauntlet,smoke}.log`.

Capture/reproduce commands:

```bash
# candidate (server on :5173 serving candidate dist)
node scripts/anim-evidence.mjs http://localhost:5173/ candidate /tmp/opencode/anim-raw/candidate
# baseline rc.9 (detached worktree built, server on :5174)
git worktree add --detach /tmp/opencode/age-of-gold-rc9 v1.0.0-rc.9
(cd /tmp/opencode/age-of-gold-rc9 && npm run build)
node scripts/anim-evidence.mjs http://localhost:5174/ baseline-rc9 /tmp/opencode/anim-raw/baseline-rc9
```

The candidate duel clips were re-captured alone with `SKIP_MOTION=1` after preserving the
already-recorded motion clips, while fixing the scripted duel driver so the sergeant
survived long enough to deliver the defeat. Both runs used real UI start/sail/dock input,
real keyboard/mouse/touch input for motion, 1280x720, quality Low set through Settings.
Only `duel-*-staged` fixed cameras use the existing debug camera hook; the
`duel-normal-camera` clip is the unstaged in-game camera.

## Evidence paths

- Committed manifest: `docs/qa/animation-evidence/manifest.json` (per-clip duration,
  container probe, frame hashes, capture/render fps, events).
- Committed offline worst-frame audit: `docs/qa/animation-evidence/worst-frames.json`.
- Committed curated stills: `docs/qa/animation-evidence/stills/{candidate,baseline-rc9,comparison}`
  (97 candidate/baseline stills + 3 side-by-side stills; event frames include guard, cuts,
  parry/block, hit/stagger, heavy enemy cut, defeat).
- Untracked videos (absolute paths):
  - `/tmp/opencode/anim-evidence/candidate/` — 11 mp4 clips: idle-{front,threequarter,side,back}
    (15s), locomotion-{front,threequarter,side} (20s), duel-{side,front,threequarter}-staged
    (15s each), duel-normal-camera (24.5s, includes defeat).
  - `/tmp/opencode/anim-evidence/baseline-rc9/` — same 11 clips for rc.9 (duel-normal 23.7s).
  - `/tmp/opencode/anim-evidence/side-by-side/` — 11 comparisons, left = rc.9 baseline,
    right = candidate, 2560x720, same angle/input timing.
  - Raw captured frames: `/tmp/opencode/anim-raw/` (2.8 GB).

All videos are H.264 / yuv420p in 60/1 Hz containers at 1280x720 (comparisons 2560x720),
15–26.6s per clip. **Container rate is 60 Hz, but real painted/rAF rate on this shared host
was mostly 30–55 fps** (`captureFps`/`rafFps` in manifest, candidate 28.7–63.1, rc.9
33.4–53.9). The encoder time-mapped and duplicated frames to 60 Hz; this is not proof of
sustained 60 fps motion.

Offline worst-frame audit (changed clips; full data in `worst-frames.json`): idle
`Cap_idle` min torso clearance 0.217 m (frame 36), max wrist twist 24.3°; `Cap_walkBrisk`
min clearance 0.229 m, wrist twist 22.0°, knee extension up to 179°; `Run_Loop`/`Dash_Loop`
min clearance 0.236/0.229 m, wrist twist 4.5°, knees 71–148°/66–148°; `Cut_Left` min
clearance 0.110 m (frame 19); `Cut_Great` wrist bend 45.0°; `Death01` max wrist twist
30.0°, bend 17.4°, clearance 0.174 m.

## Known gaps — owner / lane reviewer must watch

1. **No human verdict or owner motion sign-off.** Torc's full-clip review and the owner's
   normal-input motion review have not happened; no gate pass is claimed.
2. **60 fps live capture is not met on this host.** Containers are 60 Hz but real captured
   frames were usually below 60; need a quieter capture machine or longer dedicated capture
   to satisfy the gate's 60 fps wording.
3. **Duel side/front/three-quarter views are camera-staged** (existing debug hook) and are
   supporting evidence only; watch `duel-normal-camera` for combat acceptance. That clip
   is a town watch duel, not a deck duel; deck-duel framing was already in the salvage base
   and is covered by tests/gauntlet only, not by this visual capture.
4. **Walk is touch-only on foot:** keyboard `W` is the run animation and `Shift+W` sprint;
   the walk clips use a partial-deflection touch stick (normal touch input, touch HUD
   visible). Reviewer must judge whether the walk/run/sprint state distinction matches
   the gate's intent.
5. **No real phone/pad, no real human watcher, no watcher/geofence automation found in this
   repo.** Phone/pad performance and touch ergonomics remain unverified here.
6. Watch `Cap_walkBrisk` near-straight knee extension (179°), arms/coat clearance in idle
   and brisk walk, wrists in guard/parry/defeat, lunge thrust recovery, sprint boot
   contact/stride symmetry, and the rc.9 side-by-side clips for any motion that reads worse.
