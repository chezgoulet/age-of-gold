# Audio scope decision

> Decided 14 November 2026 and kept as written then. Since 23 December 2026 the effects
> and ambience are CC0 recordings: see the update at the end, and `docs/AUDIO.md`.

**Decision:** Age of Gold is scoped to the synthesised adaptive score and spatial
SFX implemented in `src/core/audio.js`. Recorded orchestral performances and
voice acting are **out of scope for this repository** because no recorded
assets, performers, or licences exist here. This is a formal product-scope
decision, not an unowned TODO.

**What ships**

* Eight adaptive score modes (title, sail, port, combat, dance, storm, tense,
  retire) with distinct scales, tempi, layers and intensity crossfades.
* Sea-shanty, fiddle, harp, harpsichord, brass, drum and pad voices synthesised
  at runtime; no external audio payload.
* HRTF-spatialised cannons, splashes, swords, thunder, coins and gulls;
  wind/storm ambience follows the weather simulation.
* Complete localisation-ready dialogue text with subtitles/captions.

**Reopening the decision**

Drop recorded stems under `public/audio/` and voice lines keyed by dialogue id,
then wire them into the existing `musicBus`/`sfxBus` as described in
`docs/AUDIO.md`. The subtitle/dialogue system already supports the text side.
Until assets are supplied, the synthesised score is the accepted shipped audio.

Accepted by the user: **2026-11-14**. The recorded-orchestra/voice requirement is closed as an explicit product-scope decision; the synthesised adaptive score is the delivered audio.

**Update 2026-12-23:** CC0 recordings now supply the effects and ambience, and the score plays written tunes on modelled instruments (`docs/AUDIO.md`). The accepted scope is otherwise unchanged: no recorded orchestra, no voice acting.
