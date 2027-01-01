# Audio design

Recorded sound effects and ambience, an adaptive score played by modelled
instruments, and a synthesised fallback for every effect. There is no recorded
orchestra and no voice acting: see `AUDIO_DECISION.md`.

| Layer | Where |
| --- | --- |
| Recordings | `public/audio/`, 38 sounds (31 effects in 120 takes, and 7 loops) in 127 Ogg Vorbis files, 3.8 MiB in all, from CC0 recordings except the bells and songbirds, which the build script renders (`public/audio/CREDITS.md`), built by `tools/build-audio.py` |
| Player | `src/core/samples.js` loads takes and never repeats the last one; `src/core/audio.js` places them in space, varies pitch, dulls and delays what is far away, and limits the mix |
| Soundscape | `src/game/soundscape.js`: surf by distance to the shore, wash by boat speed, wind and rain by weather, crowd by the people actually near, crickets at night, gulls and birds by day, a smith, the bell at six, noon and six |
| Footsteps | Fired when a foot lands in the animation (`FOOTFALL` in `render/people.js`) for the captain, townsfolk and guards; planks, paving, earth, wet ground or shallows |
| Score | `src/core/score.js`: period tunes and originals as notation, arranged per mode (title, sail, port, combat, dance, storm, tense, retire) for lute, fiddle, viol, pipe, harpsichord, brass and drum, with long rests at sea and ashore |
| Fallback | If a file is missing or will not decode, `audio.js` synthesises that effect as before |

## Changing sounds

* Swap a file under `public/audio/` for another of the same name, or add a take
  and raise `n` in `index.json`.
* Rebuild from sources: unpack each pack under `<src>/<entry>/x/`, then run
  `python -I tools/build-audio.py <src> public/audio` with numpy and ffmpeg.
* Add a tune to `TUNES` as `note:beats` text. Melody and chords must be the same
  length; `tests/sound.test.js` checks it.
* Voice lines could be keyed by dialogue id; subtitles already carry the text.
