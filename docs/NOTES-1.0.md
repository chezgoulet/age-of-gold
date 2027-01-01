# Age of Gold 1.0

> Draft notes for a release that has not been made. The current build is a preview,
> `v1.0.0-rc.3`, playable at <https://play.ageofgold.org/>, which is rebuilt from
> `main` on every push. What is still open is listed in [RELEASE.md](RELEASE.md).

A captain's life in the Caribbean, begun in any of six years from 1600 to 1680, in a browser. The islands lie
where they lie, the towns are founded when they were founded, and the crowns fall
out over real quarrels. What you do can bend all of it.

## What you can do

- Sail by the wind, trade, smuggle, carry passengers, hunt pirates or be one.
- Fight at sea with broadsides, board, and cross swords. A beaten ship may strike.
- Raid a town by night or land in force; govern what you take.
- Dance, court and marry; find a scattered family; hunt the men who scattered it.
- Dig for treasure and find four lost cities.
- Grow old, retire, and hand the ship to an heir.

Every one of these is taught the first time you meet it. A quartermaster will stand
by you as far as the next harbour if you ask him to.

## What it needs

Keyboard and mouse, a gamepad, or a touch screen held sideways.

A browser with WebGPU (Chrome or Edge) or WebGL2, or one of the desktop packages for Linux and Windows,
which need no connection. In a browser it is a large
download: the build carries about 215 MiB of models, textures and sound, and much of it,
the 25 townsfolk (78 MiB) included, is fetched before the title. For the measured figure
run `npm run build`, then `node scripts/release-check.mjs`. In a browser a connection is needed. Frame rates, measured on a Radeon RX 590 at 1920x1080, high:
see `docs/RELEASE.md`.

## Known limits

- Real Safari, integrated graphics, a gamepad in the hand and a real phone have not been tried. On a phone
  the size of the download and the memory it takes may be too much.
- The packages are not signed, so Windows will warn before it runs them.
- Spanish and French are complete but have not been read by a native speaker.
- The largest towns can fall below 60 frames a second.
- Houses do not collapse; forts and masts do.
- Once in about an hour of testing a frame failed to draw. The game goes on, and the
  browser console says `[game draw]`: please send that text if you see it.

Credits and licences are in `CREDITS.md` and on the title screen.
