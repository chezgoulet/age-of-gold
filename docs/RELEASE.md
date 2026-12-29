# The road to 1.0

One list. A line is ticked only when it has been done in the real game with real
keys, not by a test alone. What is not ticked is not known.

## Added to the 1.0 gate (owner, 2026-12-27)

These were added after rc.3; they sit alongside the checklist below.

- [ ] **Linux and Windows packages.** All six are built (27 December 2026, on Linux). Open until Windows and the Snap have run:
  - [x] `.deb`: installed in a clean Ubuntu 24.04 container and played there with no network; its contents also played on the RX 590 with WebGPU
  - [x] AppImage and Flatpak: started, sailed by key, saved, and the save found after a restart, on the RX 590 with WebGPU
  - [ ] `.deb` on Debian 12: installs, starts and keeps a save, but on a virtual display without a graphics card it stops drawing after a few frames. Needs a real Debian desktop
  - [ ] Snap: builds, strict and without the network; never run, since installing it needs root
  - [ ] Windows installer and portable zip: built, and the installer's contents match the unpacked game; never run on Windows. Under wine the installer stopped with code 2, cause unknown
  - [ ] The release workflow has never run on GitHub
  - [ ] Store reviews. Flathub needs `chezgoulet.org` to resolve, and it did not on 27 December 2026
- [x] **The trailer on the site.** The 60-second rc.3 trailer plays from the `#trailer` section of ageofgold.org as a 720p web copy (22 MB, with poster); recut it from the build at every big release.
- [ ] **Mobile/touch controls and full gamepad support.** Written, and checked with made-up devices only. Open until a hand has held each:
  - [x] First voyage by touch alone, on an emulated phone (800x360), to a won duel
  - [x] Every screen and place on that phone, sideways and upright: nothing cut off, too small or covered
  - [x] Every page and place entered and left by a simulated gamepad, buttons changed and kept, and the pad pulled out
  - [ ] A real phone and tablet (Android Chrome, iOS Safari): reach, heat, memory, frame rate, the size of the download
  - [ ] Real Xbox and PlayStation gamepads
- [ ] **Playtests by other people.** A few sessions run by a couple of different people beyond the owner, with observations recorded. How to run one: [PLAYTEST.md](PLAYTEST.md). None has been run.

**Where it stands:** 1.0 is not released. The latest tag is `v1.0.0-rc.10`; the public
preview at <https://play.ageofgold.org/> is built from `main` on every push, after the
unit tests and the production build only. Browser suites, frame rates and soaks are run by
hand, and the figures below are as recorded on the commits named.

## Can a stranger play it?

- [x] First voyage, start to finish, by keyboard (England 1680, 5 min; Spain 1630)
- [x] First voyage by simulated gamepad (England 1680), again on `e2bad23`
- [x] Fencing lesson: seven steps, by keyboard
- [x] First dance: she waits for each step, then the music, by keyboard
- [x] First landing taught step by step, by keyboard and mouse, to a win
- [x] First night raid: its cards come up in turn, by keyboard (that raid ended in a sword fight, not at the gaol)
- [x] Half an hour of paid work after the voyage without getting stuck, by a script pressing real keys: Spain 1680, seven jobs, 1,000 gold to 3,668; the Dutch 1630, six jobs and one lost boarding, 700 to 1,469
- [x] One voyage without a break, by a script pressing real keys and nothing moved: a villain heard of in a tavern, sailed after, boarded and ransomed to a governor (England 1680, Baron Raymondo, 22 minutes, on the sixth try; the five failures led to fixes)
- [x] The same with the long way home: Black Bart taken off Tortuga and carried to St. Kitts to be hanged (England 1630, 41 minutes, two ships lost on the way; the earlier tries failed on faults in the script and the wind)
- [ ] A person who has never seen it plays the first hour
- [ ] A real gamepad in a real hand

## Does the world hold together?

- [x] Wars break out for a stated reason, and the Crowns page shows it
- [x] Rank and land conferred by a governor
- [x] A war ended by carrying an envoy (taken on and landed by hand; the passage between was skipped)
- [x] A blockade broken and paid for: two Spanish ships boarded off St. Kitts, by keyboard
- [x] A letter of marque, two prizes under it, and one sold at the shipwright
- [x] Whole careers simulated, five ways of life, three difficulties, to retirement
- [x] The last page for revenge, family and marriage, in the browser (the deeds were set by script, not played)

## Does it run?

- [x] Tests (1,041) and production build; the three browser suites (68, 25 and 31 checks) and the release check on `e2bad23`, 27 December 2026. `npm test` gives the current count
- [ ] 60 fps at 1080p high on an RX 590, everywhere. All 54 settlements timed alone, by day, turning and at dusk, on `a2b5d0d` (`scripts/plays/frame-rates.mjs`, which prints to the console; no report is committed): 53 hold 59 or better; Puerto Cabello falls to 54 to 57 at dusk and 58 turning, where forest fills the view. Open sea 60. Single frames can still take 20 ms or so
- [x] WebGL2 in rain and storm, by day and night, beside WebGPU
- [x] From a sub-path with no outside network; old saves of versions 4 to 6 open
- [x] A 29-minute session through every kind of scene on the release code: no errors, heap 568 to 587 MB from the third round to the seventh; ten minutes more on `a2b5d0d`: no errors, heap within the same swing (445 to 605 MB)
- [ ] One null-matrix error while drawing, seen once in about 55 minutes of soak on this code and not traced; it used to stop the game, now a frame is lost and the stack is logged
- [x] Firefox and WebKit (Playwright's) boot, sail and dock on WebGL2
- [ ] Real Safari, integrated graphics

## Known and accepted for 1.0

- Houses do not collapse; forts and masts do
- Spanish and French have not been read by a native speaker
- Faces are below the standard of the big studio games
