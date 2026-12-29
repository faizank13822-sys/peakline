# PEAKLINE

A singleplayer ski and snowboard game that runs in the browser. Every run is judged like a contest: hit kickers, rails, a halfpipe and natural drops, link tricks into lines, land clean, and cross the finish.

**Play it: https://faizank13822-sys.github.io/peakline/**

![A skier upside down in a cork over the last kicker at Last Light](docs/images/last-light.jpg)

| | |
|---|---|
| ![Ember Pipe, a halfpipe at dusk](docs/images/ember-pipe.jpg) | ![Lantern Row, a village street with ice](docs/images/lantern-row.jpg) |
| ![Stormglass, a steep rocky face](docs/images/stormglass.jpg) | ![The trail map menu](docs/images/trail-map.jpg) |

## What is in it

- **Six parks**, all open from the start: Last Light, Ember Pipe, Longshadow, Hollow Pines, Stormglass and Lantern Row.
- **Skis and snowboard**, each with its own stance, handling, eight grabs and trick names.
- **Free Ride, Contest, Daily Run and School.** School teaches the controls in seven short lessons.
- **Medals and goals** that unlock jackets, helmets, goggles, skis, boards and poles. Everything is cosmetic and earned by riding.
- **Replays** with scrubbing, speed control, a free camera, an automatic edit and clip export, plus a ghost of your best run.
- **Everything is made by code**: the terrain, trees, rider, textures and sounds. The only outside pieces are the fonts and three.js, listed in [CREDITS.md](CREDITS.md).

There is no server, no account and no tracking. Progress is saved in your own browser, and Settings can export it to a file.

## Controls

| Key | On snow | In the air |
|---|---|---|
| A / D | carve | spin |
| W | tuck, and pole when slow | frontflip |
| S | brake | backflip |
| Left / Right arrow | | sideflip, or flatspin with a spin |
| Down arrow | | hold for slow motion |
| Space | hold to load, let go to pop | |
| Q / E / C | | three grabs, chosen in the Locker |
| B | nose butter, B + S for tail butter | |
| H | hold when nearly stopped to hike back up | |
| A / D on a rail | turn the slide | |
| Space on a rail | hop off | |
| V | change camera | |
| R | restart at once | |
| Esc or P | pause | |
| F | skip the gondola ride | |

How to start a trick: hold Space before the lip, press the spin or flip keys right at the lip, and let go of Space. Holding S or W with A or D at the lip gives a cork. Let go of the keys before you land.

Every key can be changed in Settings, along with picture quality, landing help, camera motion and volume. Standard gamepads work, and phones get on-screen controls.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/faizank13822-sys/peakline.git
cd peakline
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
|---|---|
| `npm test` | unit tests for the physics, judging, parks and replays |
| `npx playwright install chromium` then `npm run e2e` | plays the game in a real browser |
| `npm run build` | type check, then a production build in `dist/` |

Every push to `main` runs the checks and publishes the site through GitHub Actions.

## A short tour of the code

Think of the simulation as the match and the renderer as the TV broadcast. The broadcast can change quality without changing the score.

| Folder | What lives there |
|---|---|
| `src/config.ts` | the title, every tuning number and the quality presets |
| `src/sim/` | the whole ride: snow, air, rails, pipe, butters, landings and crashes. 120 fixed steps a second, no Three.js, no clock, no random numbers |
| `src/judge/` | scoring and trick names, as plain functions |
| `src/parks/` | one data file per park, plus the shared builder |
| `src/render/` | snow, sky, forest, village, ice reflections and the film look |
| `src/rider/` | the body, gear, poses and the rig that blends them |
| `src/replay/` | recording, playback and storage |
| `src/camera/`, `src/audio/`, `src/input/`, `src/save/`, `src/ui/` | what the names say |
| `tests/`, `e2e/` | unit tests and browser tests |
| `scripts/` | tuning tools: bots that ride a park, screenshots, draw counts, medal estimates |

To add a park, write one file like `src/parks/longshadow.ts` and add one line to `src/parks/index.ts`.

Add `?debug=1` to the address to see frame rate and draw calls. Keys 1 to 6 then switch the six picture layers off and on.

To add music, see [public/music/README.md](public/music/README.md).

The full design is in [docs/design-spec.md](docs/design-spec.md), and the choices made along the way are in [docs/decisions.md](docs/decisions.md).

## Licence

The code is [MIT](LICENSE).
