# Changelog

Newest first. Version ids are the Claude artifact versions. The hub keeps the same list.

## 2026-12-06

- **Hub** (1796559564-a361): all five tools are public, here and on claude.ai. The hub links to this site and the repository, marks the No-input mixer as Working, and its Processes card names the live version (1796432370-c642).

## 2026-12-05

- **Repository:** first commit on GitHub, with a GitHub Pages build. Taken from the live artifacts: hub 1796421024-59d9, Processes 1796432370-c642, RASER 1795995660-14bd, HSQC sonifier 1795995874-431c, TOCSY sonifier 1796043674-f3ab, No-input mixer 1795995655-4360.

## 2026-12-04

- **Processes**, version 13 (1796420929-57a0): gains a Save FLAC button (24-bit, lossless) and, like the mixer, puts MP3, WAV and FLAC in a zip by itself when Claude refuses the file type. Built on version 12.
- **Processes**, version 12 (1796420666-c85e): audio can be played through the loop. Load a track, paste an audio link, capture a browser tab or open a mic; the last two work only where the browser allows them. The input joins just after the Gain knob, with one level into the loop and one straight to the output. Presets: named, kept on the device and in your account, export and import, and they never change the volume. Record now saves MP3 (128, 192 or 320 kbps), WAV and the lossless take, with a Pack in a ZIP option. State files are now version 4 and carry the input levels; older ones still load. Version 11 only added the db and user permissions.
- **Processes**, version 10 (1796398696-a489): the delay can sit between whole samples, with Allpass (short loops) or Cubic (echoes and sweeps) and an optional smoothing glide, plus an exact-delay box. Tune to a pitch works out the delay for a note or frequency, counting every filter's timing, and Fine-tune listens to the loop and nudges it. Whole samples stays the default and is bit-identical to version 9. State files are version 3.

## 2026-12-03

- **Processes**, version 9 (1796302609-8bcf): the delay now runs from 1 sample to 3 seconds (was 20 ms), so the loop goes from pitched tones through a rough blur to echoes and rhythm. Above 50 ms the tone finder says where repeats grow or fade instead of predicting tones. Saved states hold up to 3 s of loop memory; older state files and takes still load.

## 2026-11-30

- **TOCSY sonifier**, version 6 (1796043674-f3ab): moved to engine v1.2.0. Its theme, helpers, FFT, spectrogram colour map, WAV writer and save now come from the engine, and it gains a Save FLAC button (24-bit).
- **TOCSY sonifier** added to the hub (1795998360-545c).
- **HSQC sonifier**, version 11: the ubiquitin demo FID moved out of the page into `ubiquitin-hsqc-fid.txt` (base64). The page dropped from 1.5 MB to about 90 KB; processing gives the same 99 peaks and the same sound.
- **Engine v1.2.0:** one speaker protection for every live page (the mixer's chain, checked bit-identical), and lossless export (FLAC, float WAV, zip). Pages republished: mixer 52, HSQC 10, RASER 5, Processes 8.
- **No-input mixer**, version 52: protection now comes from the engine (same sound, checked bit-identical). New Save FLAC button: 16-bit, a lossless copy of the recording at about 43% of the WAV size.
- **RASER**, version 5: gains the shared speaker protection with a Protect speakers switch, and a Save FLAC button (24-bit stereo).
- **Processes**, version 8: its limiter is replaced by the shared protection (adds the 30 Hz high-pass, RMS limiter, ceiling and fade-in). Takes are made with the engine's FLAC, float WAV and zip.
- **HSQC sonifier**, version 10: new Save FLAC button (24-bit mono).
- **Engine v1.1.0:** the round spectrum views, the pulse-and-shape analysis and plots, and the spectrogram colour map moved into the engine. Mixer 51, HSQC 9, RASER 4, Processes 7.
- **No-input mixer**, version 51: radial, octave-spiral and circular views, and pulse and shape, now come from the engine.
- **HSQC sonifier**, version 9: same views and pulse analysis as the mixer, from the engine. The pulse period is refined over several repeats, and the text also gives pulses per minute.
- **No-input mixer**, version 50 (1795994602-5746): moved to engine v1.0.0. The MP3 encoder (lamejs 1.2.1) now loads from cdnjs, so the page dropped from 325 KB to about 170 KB.
- **HSQC sonifier**, version 8 (1795994554-6dcc): moved to engine v1.0.0.
- **Engine v1.0.0** created: theme, helpers, FFT, filters, audio start-up, speaker limiter, WAV and save.
- **Processes**, version 6 (1795994076-46a8): moved to engine v1.0.0.
- **RASER**, version 3 (1795993967-647f): moved to engine v1.0.0.
- **Processes**: record and save added (1795993480-eccf): takes as a zip with 32-bit float WAV, 24-bit FLAC and the loop state; save and load the full loop state.

## Before the engine

- 2026-11-28 RASER 1795830985-b006, Processes 1795828739-5166.
- 2026-11-27 HSQC sonifier 1795809851-6e25, No-input mixer 1795796923-d58a.
