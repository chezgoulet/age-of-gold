# Character-animation gate

Applies to any change to the character rig, baked or procedural clips, gaits, idle/stand
poses, sword cuts, footwork, duel staging or the trailer. A pull request, test suite or
still contact sheet cannot pass this gate by itself; **a person has to watch the motion
on a normal-input gameplay capture**.

Written after the rc.10 regression (wrist roll in duels, warped runs, arms clipping the
waist) that passed 1,117 tests and was only caught in the finished trailer.

## What must be true before the lane starts

- State the target in measurable terms (a "realistic" adjective is not a target):
  wrist/hand orientation, elbow hinge, arm-to-torso clearance, stride geometry, foot
  contact and swing smoothness, silhouette, and the states to compare.
- Name the baseline: the last accepted tag (currently `v1.0.0-rc.9`) and its clips.
- Scope one subsystem per pass: locomotion, duels, or idle/arm clearance. Do not replace
  the rig, every gait and all fencing cuts in one commit; keep the previous clips behind a
  flag or branch so a partial rollback is possible.
- Include captured evidence from the **actual game with normal keyboard/touch input**.
  Debug hooks may stage a camera or a story beat for a trailer, but they are not
  acceptance evidence for locomotion or combat.

## Required evidence package

For each changed subsystem, attach video at **60 fps** in a fixed three-quarter, side and
front view, 15–30 seconds each, plus stills at the worst frames:

1. **Idle** — arms at rest at sides, front/side/back; hands and sleeves must not intersect
   the torso or coat.
2. **Walk, run, sprint** — start, steady cycle, turn, stop; boots stay solid (no stretched
   bones); feet do not slide or snap; knees/elbows do not hyperextend; legs do not cross
   or split unnaturally; upper body does not counter-rotate in a way that reads as warped.
3. **Duel** — guard, light and heavy cuts, parry/block, lunge, hit/stagger and a defeat;
   wrists stay neutral (no rolled/candy-wrapper hands), blade contact is readable, elbows
   and shoulders stay in plausible ranges.
4. **Side-by-side baseline** — the same angle, speed and input for the last accepted tag
   and the candidate. A change is a regression if the reviewer judges the motion worse,
   even when a metric improved.

Capture at the same frame rate and resolution for baseline and candidate. A 30 fps
stepped trailer capture is not a substitute for 60 fps live gameplay.

## Automated guards (necessary, not sufficient)

Add/keep tests that fail on real anatomical or continuity errors:

- wrist roll/pitch limits and no quaternion flips between adjacent frames;
- elbow hinge and knee/hip range limits; no hyperextension;
- upper-arm/forearm clearance from the torso and coat capsule each frame;
- foot contact height, stance drift, swing velocity/acceleration continuity at the
  stance-to-swing boundary, and no foot stretch;
- gait loop continuity and left/right symmetry;
- a test that the existing tests were not weakened/deleted to fit a change.

These are guards against obvious failure. They do not judge whether a motion reads well,
so they never replace the watched capture.

## Review and authority

- **Lane reviewer:** Torc watches the full 60 fps clip against the baseline and records
  pass/fail in the lane report. The Muse Ember lane review is triggered automatically
  when a DeepSeek/opencode lane ends, and its report is an input, not a substitute.
- **Owner review:** any release candidate or trailer needs the owner's motion sign-off.
  No release candidate is tagged or promoted before that sign-off.
- **Stop the line:** a single failure on wrists, warped locomotion or arm/torso clipping
  fails the gate for the whole candidate. Do not average it out against passing tests.
- **Staging is not acceptance:** debug staging can amplify a defect and can hide one;
  trailer samples never count as the first motion review.

## Promotion gate

- A tag is not acceptance. The site preview stays pinned to the last accepted tag via
  the `PREVIEW_TAG` repository variable while a candidate is under motion review; it is
  moved only after the gate passes. Clear/update the pin deliberately when the next
  accepted candidate exists.
- The trailer is cut only from an accepted tag, never from the candidate that is still
  under review. Keep the accepted score/soundtrack separate from the picture lock.
- If a candidate fails, roll the preview back to the last accepted tag and preserve the
  failed branch/tag for the post-mortem; do not publish the failed package draft.

## Minimum acceptance record

The lane must report: baseline tag, changed files/commits, which subsystems changed,
the evidence paths, exact test/build commands and results, the watcher/geofence checks,
the reviewer's verdict, and anything left for the owner's eye. Missing evidence means
"not verified", never "probably fine".
