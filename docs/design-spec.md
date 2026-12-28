# Build PEAKLINE: a singleplayer 3D ski and snowboard game for the browser

You are building a complete, playable game and shipping it as a GitHub project. Read this whole file before writing code. It is the spec.

PEAKLINE is a freeski and snowboard game where every run is judged like a contest. You drop in, hit kickers, rails, pipes and natural features, link tricks into lines, land clean and cross the finish. Big, clean, varied riding wins. A run lasts as long as the player wants and ends only when they cross the finish line. It should look like a cinematic winter film shot at dusk, not like a cartoon and not like a tech demo.

---

## 1. How to work

- Make the changes yourself and report what you did afterward. Do not stop to ask for approval or offer me options. If something is unclear, pick the sensible choice, write it down in `docs/decisions.md`, and keep going.
- First, save this file as `docs/design-spec.md`. Then create a short `CLAUDE.md` that points to it, lists the run, test and build commands, and says to read `docs/progress.md` at the start of every session.
- Keep `docs/progress.md` as a checklist of the milestones in section 18. Update it after each one, so that if a session ends I can just type `continue` and you know where you are.
- Work through the milestones in order. Each one must end with a game that runs, tests that pass, and a commit pushed to GitHub.
- Get the riding fun with plain shapes before making anything pretty. A beautiful game that rides badly is a failure.
- When something breaks, make a small targeted fix. Do not rewrite working files.
- Do not leave stubs, dead buttons or placeholder text. If a menu item exists, it works.

## 2. Hard limits

**Singleplayer only.** Do not build any of these, and do not leave hooks or empty menus for them: multiplayer rooms, online opponents, turn-based versus, ranked modes, cups, chat, friends, rider lists, online leaderboards, accounts, sign-in, servers, databases.

**No money systems.** No shop, currency, ads, battle pass, XP grind or daily caps.

**Free to run.** Static files only. No API keys, no paid assets, no backend, no analytics.

**Original work.** Do not copy the name, logo, park names, level layouts, music, interface wording, characters or art of any existing game, and do not use real ski brands. Real trick names such as cork, bio and backflip are ordinary sport vocabulary and are fine. The working title is PEAKLINE. Store it in one constant so I can rename the game in one line.

**Assets.** Generate models, textures and sounds in code. If you use anything from outside, it must be CC0 or an open font licence, and it must be listed in `CREDITS.md` with its source and licence.

## 3. Stack and GitHub setup

- Three.js with `WebGLRenderer` (WebGL 2), Vite, TypeScript in strict mode, Vitest for unit tests, Playwright for browser checks. Use the latest stable versions that work together and commit the lockfile.
- Plain HTML and CSS for menus and HUD. No React.
- Hand-written physics. No physics engine: the snow, rails and pipe need custom behaviour that is easier to control directly.
- Current desktop Chrome is the main target. Edge, Firefox and Safari should also work.

GitHub:

1. Run `git init -b main` and add a proper `.gitignore`, MIT `LICENSE` and `README.md`.
2. Create a public repo with `gh repo create peakline --public --source=. --remote=origin --push`. If that name is already taken on my account, use `peakline-game`. Never overwrite an existing repo.
3. Set `base: './'` in the Vite config so the site works from a subfolder address.
4. Turn on Pages with `gh api --method POST "repos/{owner}/{repo}/pages" -f build_type=workflow`.
5. Add a GitHub Actions workflow that runs type checks and unit tests, builds, and deploys to GitHub Pages on every push to `main`. If the first run started before Pages was on, run it again.
6. If `gh` is missing or not logged in, finish everything locally and give me the exact commands to run at the end.

The README needs a screenshot, the live link, the controls, how to run it locally and a short tour of the code.

## 4. Code layout

```
src/
  main.ts               boot, main loop, screen changes
  config.ts             title, tuning numbers, quality presets
  input/                keyboard, gamepad, touch, remapping, per-tick input frames
  sim/                  the whole game simulation, no Three.js or browser code in here
    sim.ts              step(state, input) => state
    ground.ts           carving, speed, takeoff
    air.ts              rotation, axis lock, grabs
    rail.ts  pipe.ts  butter.ts  landing.ts
    surface.ts          height, slope and surface type at any point
  judge/                pure scoring functions and trick names
  parks/                one data file per park plus the shared builder
  rider/                body, skis, board, poses, blending
  render/               snow, sky, lights, instancing, reflections, volumetrics, post
  camera/  audio/  ui/  replay/  save/
tests/  docs/  e2e/
```

**The rule that matters most:** `sim/` and `judge/` never import Three.js, never touch the screen, never read the clock and never call `Math.random`. Think of the simulation as the match and the renderer as the TV broadcast. The broadcast can change quality without changing the score.

- Fixed step of 120 ticks per second. The renderer blends between the last two ticks. After a long stall, drop the extra time instead of trying to catch up.
- Input is captured once per tick into a small record. The same park, seed and input list must always give the same run and the same score.
- Slow motion means running fewer ticks per real second. It never changes the tick length.
- Units are metres, seconds and radians. Gravity is 9.81.

## 5. Controls

| Key | On snow | In the air |
|---|---|---|
| A / D | carve left / right | spin left / right |
| W | tuck and pole for speed | frontflip |
| S | brake | backflip |
| Left / Right arrow | | sideflip, or flatspin when combined with a spin |
| Down arrow | | hold for half-speed slow motion |
| Space | hold to load, release to pop | |
| Q / E / C | | three grabs |
| B | nose butter, B + S for tail butter | |
| H | when nearly stopped, hold to hike back uphill | |
| Space on a rail | hop off | |
| A / D on a rail | turn the slide | |
| F | skip the gondola | |
| V | change camera | |
| R | restart instantly | |
| Esc or P | pause | |

- Every key can be remapped, with a warning when two actions share a key. Avoid Ctrl and Shift as defaults because they trigger browser and Windows shortcuts.
- Stop the arrow keys and Space from scrolling the page. When the window loses focus, release all keys and pause.
- While B is held, S means tail butter and does not brake.
- Support standard gamepads with analog carving and spinning, and show the matching button prompts for whichever device was used last.
- Add touch controls in the last milestone: a steering stick on the left, with pop, grab and flip buttons on the right.

## 6. Riding on snow

The feeling to aim for is heavy, fast and smooth, with an edge that bites. These are starting values. Tune by feel, but keep them in `config.ts`.

- Speed comes from the slope: `acceleration = g * (sin(slope) - 0.05 * cos(slope)) - drag * speed²`. Use drag 0.0043 standing and 0.0023 tucked. On a 14 degree slope that levels out near 76 km/h standing and 103 km/h tucked. Hard cap at 130 km/h.
- Poling only helps under 6 m/s, so the rider never gets stuck.
- Carving turns the skis, and the edge pulls the direction of travel toward where the skis point. Grip is strong at small angles and slips at large ones, so a hard turn at high speed skids, sprays snow and loses speed. Turning gets slower as speed rises.
- Braking swings the skis sideways and scrubs speed hard.
- Snow types: groomed, powder (slower, softer landings, big spray), ice (fast, weak grip).
- Riding backward is called switch. It is fully rideable and it is tracked at takeoff.
- Holding Space loads the legs for up to 0.6 s. Releasing adds up to 2 m/s straight off the surface. Kickers launch the rider without it.
- Takeoff happens when the snow falls away faster than gravity can pull the rider down. Do not glue the rider to the ground over a kicker lip.
- Hitting a tree, a rock or the side of a kicker causes a crash. Leaving the park boundary fades to a quick reset at the last safe point, with the current line lost.
- After a crash the rider tumbles for about 1.2 s, then stands back up and keeps going. The run is never over because of a crash.
- The player can stop anywhere and stay there. Once the rider has braked to a stop, they hold still until the player steers, poles or hikes. Nothing pushes them down the hill.
- Holding H below 1 m/s makes the rider carry their skis and jog uphill at about 4 m/s, steered with A and D, so they can hit any feature again. They cannot hike above the start gate. Letting go puts the skis back on.

## 7. Jumps

These sizes were tested in a simulation, using the physics above and an air drag of 0.0008 * speed². The speed window is where the rider clears the flat part and still lands on the slope, even with a full pop.

| Kicker | Lip angle | Lip height | Gap | Landing | Ideal speed | Speed window | Airtime at ideal speed |
|---|---|---|---|---|---|---|---|
| Small | 20° | 1.4 m | 8 m | 24°, 32 m long | 41 km/h | 31 to 56 km/h | 1.6 s |
| Medium | 24° | 2.2 m | 18 m | 28°, 50 m long | 56 km/h | 46 to 71 km/h | 2.3 s |
| Large | 28° | 3.2 m | 32 m | 32°, 75 m long | 72 km/h | 61 to 88 km/h | 3.3 s |
| Huge | 31° | 4.2 m | 48 m | 35°, 105 m long | 86 km/h | 75 to 104 km/h | 4.2 s |

The top of the gap slopes down at 6 degrees. Shape the run-up as a smooth curve so the rider is not jolted at the bottom of the ramp.

Show the speed window on the HUD as a small gauge when a kicker is coming up. Mark kicker lips and landing edges with dyed lines in the snow, as real parks do, so jumps are readable at speed.

Write a test that flies each kicker at the low end, ideal speed and high end of its window and confirms that it lands on the slope.

## 8. Rotation in the air

Do not track tricks with Euler angles. They flip out at steep angles and give wrong names. Use two counters and build the pose from them:

- `flipAngle` turns around a flip axis that is locked at takeoff.
- `spinAngle` turns around the rider's own head-to-toe line.
- Final pose = takeoff pose, then the flip rotation, then the spin rotation.

This is like a spinning top that is also being tipped over. Counting each motion separately means the game always knows what the rider did.

The keys held from 0.12 s before the lip to 0.08 s after it choose the axis:

| Keys at the lip | Result |
|---|---|
| A or D | flat spin on the vertical |
| S / W | backflip / frontflip |
| Left or Right arrow | sideflip |
| A or D with S | cork: the backflip axis turned 35° toward the spin |
| A or D with W | bio: the frontflip axis turned 35° toward the spin |
| A or D with an arrow | flatspin: the sideflip axis leaned back 35° |

- Top speeds are 480 degrees per second for spin and 360 for flip, reached in about 0.2 s. That gives roughly a 540 to 720 on the small kicker, a 1080 on the medium and a 1440 on the large.
- Letting go of the keys opens the body and slows rotation to 30 percent. Pressing again speeds it back up. That is how the player times a landing.
- A spin started after the lip on a plain flip only tilts the flip slightly and earns no spin credit. A flip key pressed after the lip on a plain spin only leans the body and earns no inversion.
- Landing help: in the last 0.35 s before touchdown, ease the flip toward the nearest full turn if it is within 60 degrees, and the spin toward the nearest 180 if it is within 35 degrees. Offer Off, Normal and High. Record the setting in replays and best scores.
- Grabs reach the ski with real arm movement. A grab counts after 0.3 s. Skis get Safety, Mute, Japan, Tail, Nose, Blunt, Truck Driver and Octo. Snowboards get Indy, Mute, Stalefish, Method, Melon, Tail, Nose and Japan. The player assigns any three.
- Draw a soft shadow under the rider and a faint predicted landing mark on the snow. Depth is very hard to judge without them.

## 9. Rails, butters and the pipe

**Rails**
- Snap on when the rider is within 0.6 m of the bar, dropping toward it, and travelling within 35 degrees of its direction. Keep the speed that runs along the rail.
- A and D turn the slide in quarter turns. Drifting balance is shown by the rider's body and a small HUD arc, and it is corrected with short taps. Falling off sideways ends the slide. It is only a crash if the rider lands badly.
- Space hops off, and spins on and off the rail count.
- Support flat, down, kinked, curved and gap rails, boxes, and roof or balcony edges, all from one path-based rail type.

**Butters**
- Press onto the nose or tail and spin slowly on the snow. Small flat points, limited per run.

**Halfpipe**
- A height map cannot hold near-vertical walls. Build the pipe as its own surface from a cross-section curve swept downhill, with walls up to 86 degrees, and have `surface.ts` return whichever surface the rider is actually on.
- The rider pumps the walls, leaves the lip, and comes back down onto the same wall. Speed must carry from wall to wall. Give a small amount of help pulling the rider back over the wall so airs do not drift onto the flat deck.

## 10. Landing

Measure three things at touchdown:

- `off`: the angle between the skis and the direction of travel, folded so that landing backward is fine. Use `min(angle, 180 - angle)`, which gives 0 to 90.
- `lean`: the angle between the body's up direction and the snow's up direction.
- `impact`: speed straight into the snow, in m/s.

Then:

- **Clean:** off up to 15°, lean up to 25°, impact up to 15.
- **Otherwise** work out `q = max((off - 15) / 60, (lean - 25) / 30, (impact - 15) / 5)`.
- **Sketchy:** q from 0 to 1. The line keeps `0.85 - 0.40 * q` of its points.
- **Crash:** q above 1. The line is lost.

## 11. Judging

Pure functions in `judge/judge.ts`. Five criteria: difficulty, amplitude, execution, variety, flow.

**One air**
```
t          = larger of spin and flip, in turns, using the named (rounded) rotation. Never add them.
rotation   = 1200 * t² + 600 * t
difficulty = rotation * (1 + 0.20 * inversions, capped at 3) * (1.2 if takeoff was switch)
grabHold   = 1.0 at 0.3 s, rising evenly to 1.3 at 1.2 s. Uses the longest grab.
grabCount  = 1.0 for one grab, 1.2 for two different grabs, 1.3 for three
amplitude  = (400 * airtime + 150 * peakHeight) * (1 + style / 100)
air        = (difficulty * grabHold * grabCount + 500 per different grab + amplitude) * repeat
```
Peak height is the greatest clearance above the snow directly below. Inversions are full flip turns, rounded. Hops off plain snow score only with at least 0.9 s of air and 1.0 m of height.

**Rails:** `(900 * seconds + 500 per quarter turn or hop) * repeat`

**Butters:** press 150, 180 = 350, 360 = 700. The first four in a run pay 100, 70, 45 and 25 percent. After that, nothing.

**Variety:** remember the last three landed tricks. A trick that is not in that memory pays 100 percent. If it appears once, twice or three times, it pays 65, 40 or 25 percent. Changing direction, axis, switch or forward takeoff, or feature type (kicker, rail, pipe, natural) makes it a different trick. More degrees or a different grab does not.

**Lines:** a line starts when the rider leaves the snow and ends when they touch it again. Each air or rail is a link. Multiply the sum by 1, 1.3, 1.6, 1.9 or 2.2 for one to five or more links.

**Banking**
```
clean   = line * 1.15 + 500
sketchy = line * keep
crash   = 0
```
Round once, at the very end.

**Style meter, the signature idea of this game.** It runs from 0 to 100 and starts at 0 each run. A clean landing with a new trick adds 25, a sketchy one adds 12, a repeat takes away 15, and a crash halves it. It boosts amplitude as shown above, using the value from before the trick. As it fills, the rider's trail and the edge light on their jacket glow warmer, so good riding is visible without reading a number.

**Repeat hits.** Runs have no time limit and riders can hike back up, so points must not be endless. Every kicker, rail and natural lip has its own ID. In one run, a feature pays 100 percent the first time it scores, 50 the second, 25 the third, then nothing. Apply this to each link on top of the variety rule, and show it plainly, such as `2ND HIT, 50%`. Crashed attempts do not count as a hit, so players can keep trying until they land it.

**Nothing scored:** crashes, grabs under 0.3 s, tiny hops, and any pipe air or plain snow hop less than 15 m up or down the hill from one that already scored in this run.

Use these as exact unit tests. They were calculated from the formulas above. All are first hits on a feature, single airs, from forward, with style 0, unless stated.

| Case | Banked |
|---|---|
| 360, 1.6 s, 2.7 m, clean | 3,772 |
| Same, with a 0.2 s grab | 3,772 |
| Backflip, 1.6 s, 2.7 m, clean | 4,186 |
| Cork 720, one inversion, 1.2 s grab, 2.3 s, 5.2 m, clean | 13,794 |
| Same trick, landed 45° off | 7,514 |
| Same trick, third time in a row, clean | 5,818 |
| Same trick, crashed | 0 |
| Switch double cork 1080, two inversions, grabs of 1.2 s and 0.6 s, 3.3 s, 9.5 m, style 60, clean | 44,676 |
| Line: 270 on (0.7 s, 1.0 m), 2 s rail with one quarter turn, 270 off (0.7 s, 0.8 m), clean | 10,399 |

**Trick names** live in `judge/names.ts` and are read from what the body did, never from which keys were pressed. Round spins to the nearest 180, or to the nearest 90 onto and off rails. Examples: `SWITCH DOUBLE CORK 1080 LEFT + MUTE`, `BACKFLIP`, `BIO 720 RIGHT`, `270 ON`, `HOP`. Snowboards use `FS`, `BS`, `CAB`, `WILDCAT` and `TAMEDOG`, worked out from regular or goofy stance. Show repeats plainly, such as `CORK 720 LEFT, 2ND TIME, 65%`.

## 12. Parks

One mountain, six parks, all open from the start. Each park is a data file that lists its slope profile, features, scenery rules, lighting and medal scores, so adding another later means adding one file.

| Park | What it is | Look |
|---|---|---|
| **Last Light** (~950 m) | The starter slopestyle park | Groomed bowl above a sea of cloud, sun 6° over the ridge, drifting ice crystals |
| **Ember Pipe** (~400 m) | Superpipe | Just after sunset, warm lamps along both walls, violet sky |
| **Longshadow** (~950 m) | Big air, three huge kickers | Golden hour, start tower on a bare ridge, very long shadows |
| **Hollow Pines** (~2.2 km) | Tree run with about 14 jumps and 8 rail zones | Blue hour, falling snow, small work lamps between the trunks |
| **Stormglass** (~3 km) | Big mountain: cliffs, powder faces, natural lips | Broken storm cloud, moving sun shafts, a frozen lake at the bottom |
| **Lantern Row** (~1.5 km) | A village at night with roof gaps and balcony rails | Lit windows, hanging lanterns, icy streets |

**Last Light layout.** I simulated this one. A rider who holds nothing and a rider who tucks the whole way both land all three jumps, in about 59 and 49 seconds.

1. 55 m at 16°, then 15 m at 8°, then the small kicker (lip near 68 m)
2. 95 m at 7°, then a 20 m flat rail near 200 m
3. 120 m at 9°, then the medium kicker near 338 m
4. 130 m at 7°, then a 28 m down rail near 530 m
5. 150 m at 13°, then the large kicker near 703 m
6. 150 m at 6° through the finish arch

**Longshadow layout,** also simulated: 110 m at 30°, 20 m at 12°, then a huge kicker. After each of the first two landings, 150 m at 12° leads into the next huge kicker. End with 140 m at 5° to the finish. Holding nothing clears all three. Tucking the whole way overshoots the second.

Starting medal scores for Last Light: Bronze 15,000, Silver 40,000, Gold 90,000.

For every park, write a simple bot that rides hands off and one that tucks. The hands-off bot must reach the finish without getting stuck and without missing a main jump's landing. On Longshadow, only the hands-off bot has to clear every jump, because that park is meant to punish riders who never brake.

## 13. Modes and goals

- **Free Ride:** any park, instant restart, live score.
- **Contest:** three runs, the best one counts, judged against the park's medal scores. Show a five-part judge breakdown after each run.
- **Daily Run:** the date picks a park and one featured trick. The first clean landing of that trick pays double. It works offline, and it keeps its own best score so it never pollutes the normal records.
- **Ghost:** ride against a see-through replay of your own best run. It can be turned on in any mode.
- **School:** short interactive lessons for carving, popping, spinning, grabbing, corks, rails and switch. Each one checks that you actually did it.

Each park has three medals and five specific goals, such as landing a clean switch 540 or linking three features in one line. Medals and goals unlock jackets, helmets, goggles, skis, boards and poles. Everything is earned by riding and is only cosmetic.

**Locker:** outfit, helmet, goggles, skis or board, poles, three saved outfits, and grab assignments.

**Run flow:** pick a park on an illustrated trail map, ride a short gondola shot that F skips, stand in the start gate, ride, finish, see results, then ride again or watch the replay. Pressing R must put the rider back in the gate in under half a second.

**When a run ends.** Crossing the finish line is the only thing that ends a run, in every mode.
- No timer, no countdown, no time bonus or penalty, and no ending for crashing, stopping, hiking, going out of bounds or standing still.
- The finish line spans the full width of the course so it cannot be missed. If the rider crosses it in the air or on a rail, let them land and bank the line first, then end the run.
- Results, medals, best scores and ghosts are saved only for runs that cross the line. Restarting or quitting to the menu throws the run away without a results screen.
- Pausing lasts as long as the player likes, and the run picks up exactly where it was.

**Saving:** settings, bests, medals and outfits go in localStorage. Replays go in IndexedDB. Give saves a version number, handle blocked or full storage without crashing, and add export and import of a save file.

## 14. HUD and menus

During a run, show only the total score, the line in progress with its multiplier, speed, the style meter, and a small progress line down the course. The trick name builds up live near the lower centre while the rider is in the air. On landing, show `CLEAN`, `SKETCHY` or `CRASH` with the points for about a second. Nothing may cover the rider or the landing. Include an option to hide the HUD.

The results screen shows the score, medal, personal best, best three tricks, the five-part breakdown, the longest line, and buttons for ride again, replay and park map.

Visual direction: a trail map and judge's scorecard, printed at dusk. Contour lines, thin rules, trail-sign shapes, lots of empty space. Avoid slanted comic lettering, dark glass cards, neon gradients and stock dashboard styling.

- Colours: ink `#0A1B22`, deep teal `#0E2A33`, shadow snow `#5FA3A8`, lit snow `#FFE9D2`, sun amber `#FF9A3C`, ember `#E4572E`, night violet `#3A2E4F`
- Type: Barlow Condensed for headings and numbers, Barlow for text, bundled with the project. Use fixed-width digits so the score does not wobble.
- Menus work fully by keyboard and gamepad, with a clear focus state.

## 15. Rider and animation

The rider is the hero of every frame and needs far more detail than the scenery.

- Build a skinned body with about 18 to 22 bones in code, with believable adult proportions. Jacket with folds, seams, zip and pockets, baggy pants, gloves, boots, helmet, and goggles that reflect the sky.
- Skis have twin tips, a sidecut, bindings, edges and an original topsheet pattern. The snowboard gets the same care, with a sideways stance and no poles.
- Use named poses blended by springs, not canned clips: neutral, tuck, carve left and right, brake, load, pop, spin wind-up, tight rotation, open rotation, each grab, spotting the landing, absorb, rail slides, butters, tumble, get up, and a small celebration.
- Legs use inverse kinematics so both skis follow the snow. Knees absorb bumps and landings. The head looks toward the landing before the body gets there. Loose clothing trails slightly behind movement.
- A grab must visibly connect hand to ski. Check every one up close.

## 16. The cinematic look

Go for cinematic realism. Add these six layers in this order, only after the riding works. After each one, take a screenshot, look at it, and fix what is wrong before starting the next. Keep a debug panel at `?debug=1` where keys 1 to 6 switch each layer on and off. If switching a layer off changes nothing you can see, that layer is not finished.

**1. Instancing: fills the world.** Build small kits of parts and repeat them with `InstancedMesh`: several pine shapes with snow load, rocks, fences, flags, course markers, lift towers, snow guns, cabins, windows, lanterns. Use a seeded generator to vary size, lean, colour and snow cover so copies are not obvious. Use simpler versions at a distance and layered ridgelines beyond the park.

**2. Physically based materials: makes surfaces believable.** Use standard and physical materials with colour, normal and roughness maps generated on canvas. Snow gets the most work:
- groomer corduroy on runs, wind ripples and soft lumps in powder, scraped ice near lips
- shadows that lean blue-teal and sunlit faces that glow slightly warm, as if light passes through
- tiny sparkles that shift with the camera, only in direct sun, and never as noisy static
- ski tracks that stay carved in the snow, keeping about the last 3 km so very long runs do not fill up memory

Vary roughness everywhere, because even roughness is what makes things look like plastic. Add an environment map or metal rails will look black. Mark colour maps as sRGB and leave normal and roughness maps as linear data.

**3. Reflections: only where they belong.** Snow is not a mirror. Use a half-resolution planar reflection on the frozen lake in Stormglass and the icy street in Lantern Row, broken up by the surface's normal map and masked so that snow-covered patches stay dull. Everywhere else, use environment reflections on goggles, rails, windows and polished ice.

**4. Glow and bloom: brings it to life.** Lamps, windows, lanterns, gondola lights and the sun edge use bright emissive values. Set the bloom threshold high enough that only real light sources glow, and make sure sunlit snow never blooms into a white blur. Bloom does not light nearby objects, so add a few real lights and painted glow on the snow beneath the lamps.

**5. Light in the air: gives it depth.** Distance haze tinted to match the sky, low sun shafts between trees and ridges, soft cones under lamps, drifting ice crystals and snowfall that brighten in the light, mist from snow guns, and thick spray from edges and landings that catches the sun from behind. The path ahead must stay readable. Haze must never hide a kicker or a landing.

**6. Colour grading: makes it look like film.** Use ACES or AgX tone mapping with tuned exposure, one main grade of teal shadows and amber highlights with small changes per park, gentle contrast, a light vignette and light grain. No chromatic aberration. Convert to the output colour space once, at the very end.

Use long, stable shadows from the low sun with cascaded shadow maps, or a shadow camera that follows the rider and snaps to whole texels so edges do not shimmer. Never place the sun so that it blinds the player on the run-up to a jump.

**Camera**
- Chase (default), close, first person, and trick cam.
- The chase camera follows the direction of travel, not the body, so it never spins with the rider. It has a slight lag, widens from 62 to 80 degrees with speed, leans a little in carves, and pulls back and tilts down in the air so the landing is always in view.
- Small shake on heavy landings and crashes. Never let the camera go under the snow or inside a tree.
- Add sliders for shake, field of view and motion, plus a reduced-motion setting that turns off shake, lean and speed widening.

## 17. Sound, replays and settings

**Sound.** Make all effects with the Web Audio API: wind that rises with speed and goes hollow in the air, edge hiss that follows carve angle and snow type, rail grind with a metal ring, pop, landing thumps that scale with impact, crash, gondola hum, distant lift noise, and a short warm tone for a clean landing. In slow motion, everything drops in pitch. Start audio only after the first key press or click. Ship without music, but load any tracks I later put in `public/music/` through a small list file with credits.

**Replays.** Save the last five runs automatically, plus each park's best.
- Store the input list, seed, park and simulation version, then run it again to play it back. Also store a position check once per second. If a replay drifts or comes from an older version, say so instead of showing a wrong run.
- Runs can be very long, so record inputs only when they change and save a full snapshot of the simulation every 10 seconds. That keeps files small and scrubbing fast.
- Store ghosts as saved positions, 20 per second, so they still work after I retune the physics.
- Playback has pause, scrubbing, speed control, free camera, all ride cameras and an automatic edit that cuts between angles on jumps.
- Export clips with the browser's own recorder. Use MP4 where the browser supports it and WebM where it does not.

**Settings.** Quality (Low, Medium, High, Auto), resolution scale, volume sliders, controls, landing help, camera, HUD scale, colour-blind safe landing colours, reduced motion.

**Performance.** Aim for a steady 60 fps at 1080p on a mid-range laptop on Medium, and at least 30 fps on a recent phone on Low. Cap pixel ratio at 2. When Auto needs to save power, reduce in this order: light shafts, reflection resolution, bloom resolution, shadow size, pixel ratio. Do not create new objects inside the main loop. Clean up GPU memory when switching parks. First load should be under 6 MB.

## 18. Build order

Finish each milestone fully before starting the next one.

1. **Repo and live page.** Project set up, tests running, workflow green, an empty scene live on GitHub Pages.
2. **Riding.** Last Light as plain shapes, capsule rider, carving, tucking, braking, stopping, hiking back up, switch, chase camera, finish line, restart. *Done when* going down the hill is fun with no tricks at all.
3. **Air and landing.** Pop, kickers, rotation, axis lock, grabs, landing check, crash and recovery. *Done when* every jump test passes and a player can land a cork 720 on purpose.
4. **Rails and judging.** Rails, scoring, names, repeat hits, style meter, HUD, results, saved bests. *Done when* every example in section 11 passes and a full run works from gate to results.
5. **Rider.** The real body, skis, poses and grabs replace the capsule.
6. **Cinematic pass on Last Light.** All six layers, camera polish, sound. *Done when* a random mid-air screenshot could pass for a frame of a ski film.
7. **Replays, ghost, slow motion, butters.**
8. **More parks.** Ember Pipe, Longshadow, Hollow Pines, then Stormglass and Lantern Row, each with its own look and medal scores.
9. **Snowboard.** Own stance, animation, grabs, names and slightly looser, surfier handling.
10. **Modes and menus.** Trail map, Contest, Daily Run, School, goals, locker, settings, gamepad, touch.
11. **Final pass.** Performance, accessibility, README, screenshots, bug hunt.

## 19. Checks

**Unit tests:** every scoring example, trick naming across many spin, flip and stance combinations, repeat memory, landing limits, kicker speed windows, a test that plays the same inputs twice and gets an identical result, a test that stands still for 30 simulated minutes and confirms the run is still going, and a test that hits one kicker four times and gets paid 100, 50, 25 and 0 percent.

**Browser tests:** expose a small `window.__peakline` test handle in development and test builds only, able to load a park, feed inputs, step the simulation and read the state. Use it with Playwright to go from the menu to a full run, results and restart, and fail on any console error. If headless Chrome has no graphics card, use software rendering and judge the frame rate separately.

**Look at the game yourself.** At the end of every milestone from 2 onward, take screenshots at the start gate, mid-carve, mid-air, on a rail and at the busiest moment. Open them and study them. Look for plastic surfaces, obvious repeats, everything glowing, blown-out white snow, crushed blacks, haze hiding a landing, feet sinking into or floating above the snow, broken limbs, and text covering the action. Fix what you find before moving on.

**Before you call it finished,** open the live GitHub Pages address, not only the local build, and play a full run there.

## 20. When you are done

Report back in plain language:

- the live link and the repo link
- what was built, one line per milestone
- anything that is unfinished or weaker than this spec asked for, said plainly
- the choices you made where the spec was unclear
- the exact commands to run it locally
- the five numbers in `config.ts` I should play with first to change how the game feels

Start with milestone 1 now.
