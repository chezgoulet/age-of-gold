# Packages

```bash
npm run package:linux      # .deb and AppImage
npm run package:win        # Windows installer and portable zip (on Linux this needs wine; see below)
npm run package:flatpak    # needs flatpak-builder, and package:linux first
npm run package:snap       # needs snapcraft, and package:linux first
VERSION=v1.0.0-rc.5 npm run package:linux    # names a build; without it, it is marked -dev
```

Everything lands in `release/` (not committed) with `SHA256SUMS.txt`. Nothing here publishes anything.
`.github/workflows/packages.yml` builds all of it when a `v*` tag is pushed and attaches it to a **draft** release.

| File | For |
| --- | --- |
| `../electron-builder.yml` | .deb, AppImage, Windows |
| `snap/snapcraft.yaml` | Snap, strict, without the network |
| `flatpak/` | Flatpak on the Electron BaseApp with zypak, without the network |
| `linux/` | the desktop entry and the AppStream page |
| `screenshots/` | pictures for the shops: `scripts/store-shots.mjs` |
| `icons/` | made by `tools/make-icons.py` from the coin render |

## The shell

`electron/main.cjs` serves `dist/` at `app://age-of-gold`. **Never change that address**: a browser keeps saves by
address, and so every save would be lost to its owner. Saves are in the user's configuration folder under
`Age of Gold` (`~/.config/Age of Gold`, `%APPDATA%\Age of Gold`; Snap and Flatpak keep their own). Uninstalling leaves
them. `--webgl2` starts without WebGPU, for a card that gives trouble.

## Checking a build

```bash
scripts/desktop-check.sh wayland <program>   # a GNOME shell without a screen, drawing with the real card
scripts/desktop-check.sh x11 <program>       # under Xvfb
```

It starts the program, looks for the title, tries to reach the network and to leave the page (both must fail), sets
sail by key, saves, starts again and finds the save, and starts a second copy, which must step aside.

## Known

- The packages are not signed: Windows SmartScreen will warn, and macOS is not built.
- Snap: gamepads need `sudo snap connect age-of-gold:joystick` until the store grants it by itself. Chromium's own
  sandbox is off inside the snap (`--no-sandbox`): strict confinement does that work.
- AppImage: on systems that forbid user namespaces to unknown programs (Ubuntu 24.04), it starts without
  Chromium's sandbox. The .deb installs an AppArmor profile and keeps it.
- Flathub asks for proof of the domain in the app id, so `chezgoulet.org` must resolve and carry its token. It also
  wants the source as a download with a sum in place of the local folder in the manifest.
- On Linux without wine, the installer can be made in `electronuserland/builder:wine`.
