# Auto_hostile

Sound instruments that run in the browser: feedback loops, a nuclear-spin oscillator and NMR spectra turned into sound. Each tool is a single page with no build step and no server; the audio is made live in your browser.

**Open them:** https://autohostileprocesses.github.io/auto-hostile/ (all five are also public on claude.ai, linked from the hub there: https://claude.ai/artifact/2CzAg4GemWjdPSZBouRS3t)

| Tool | What it is | Page |
|---|---|---|
| Processes | The bare feedback loop: gain, five kinds of filter, one clip stage and a delay, feeding back into itself. Play a track or live input through it, save presets, record to MP3, WAV or FLAC. | [processes/](https://autohostileprocesses.github.io/auto-hostile/processes/) |
| RASER | A nuclear-spin feedback oscillator. Lines in one coil pull on each other, beat, and can turn chaotic. | [raser/](https://autohostileprocesses.github.io/auto-hostile/raser/) |
| HSQC sonifier | Turns a 2D ¹H–¹⁵N HSQC into sound from its raw FIDs. Each peak becomes one tone. | [hsqc/](https://autohostileprocesses.github.io/auto-hostile/hsqc/) |
| TOCSY sonifier | Every residue of ubiquitin during TOCSY mixing: magnetisation flows from the amide proton into the side chain, and each proton sings at its own chemical shift. | [tocsy/](https://autohostileprocesses.github.io/auto-hostile/tocsy/) |
| No-input mixer | A small-format mixer feeding back into itself, with three clip stages, 30-band EQs, effects, envelopes and presets. | [mixer/](https://autohostileprocesses.github.io/auto-hostile/mixer/) |

The hub (the home page) shows every tool with its version, what it shares with the engine, and the changelog.

**Turn your volume down first.** Feedback can jump in level. Every live page has a Protect speakers switch: a 30 Hz high-pass, a limiter that holds sustained level to about −16 dBFS RMS, a −3 dBFS ceiling and a half-second fade-in.

## How the repository is laid out

```
engine/       ah-core.js, ah-core.css: the shared engine (master copy)
hub/          the hub page
processes/    raser/  hsqc/  tocsy/  mixer/    one folder per tool
scripts/      build-pages.sh, sync-engine.ps1
```

Each folder holds `index.html` plus a copy of the engine, so every folder works on its own. The tools are also published as Claude artifacts, and those can only load files that sit beside the page.

### Page files are "body only"

The `index.html` files have no `<!doctype>`, `<html>` or `<head>`: they are stored the way Claude artifacts store a page, and claude.ai adds that wrapper when it serves one. `scripts/build-pages.sh` adds the same wrapper when it builds the GitHub Pages site, so the page files never need editing for GitHub. It also points the hub's links at the tool folders instead of claude.ai.

### The engine

`ah-core.js` (v1.2.0) defines `window.AH`: the theme, small helpers, FFT, filters, audio start-up, the shared speaker protection, WAV, FLAC and zip export, saving, the round spectrum views and the pulse analysis. `ah-core.css` is the shared look.

Change the engine in `engine/`, then copy it into every folder:

```powershell
.\scripts\sync-engine.ps1
```

`.\scripts\sync-engine.ps1 -Check` only reports which copies differ. The Pages build also warns when a copy has drifted.

Each tool's own audio code (its AudioWorklet) stays inside its page, because a worklet cannot see the engine.

## Running it locally

The pages need to be served over http (not opened as files), because they load the engine and data files beside them.

```bash
bash scripts/build-pages.sh
```

Then serve `_site/` with any static file server and open it in the browser.

## Versions

Every change is listed in [CHANGELOG.md](CHANGELOG.md) and in the hub. Version ids such as `1796043674-f3ab` are the Claude artifact versions the files were taken from.

## Data and credits

- **Ubiquitin proton shifts (TOCSY):** BMRB entry 68, Weber, Brown & Mueller, *Biochemistry* 1987.
- **Ubiquitin HSQC FIDs (HSQC):** a 1 mM ¹⁵N ubiquitin echo / anti-echo HSQC at 500 MHz, stored base64 in `hsqc/ubiquitin-hsqc-fid.txt` because artifacts do not serve raw binary files.
- **MP3 encoder:** [lamejs](https://github.com/zhuker/lamejs) 1.2.1, LGPL-3.0. Processes ships it as `processes/ah-mp3.js`; the mixer loads it from cdnjs.
- **Font:** Barlow Semi Condensed, from Google Fonts.

## Licence

The code, pages and text in this repository are under [CC BY-NC 4.0](LICENSE): you may share and adapt them, with credit, but not for commercial use. lamejs keeps its own licence (LGPL-3.0), and the NMR data keep their original terms.
