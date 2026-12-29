# Progress

All eleven milestones are built.

- [x] 1. Repo and live page: tests, build and deploy run on every push
- [x] 2. Riding: carve, tuck, brake, stop, hike, switch, finish, restart
- [x] 3. Air and landing: pop, kickers, rotation, axis lock, grabs, landing check, crash and recovery
- [x] 4. Rails and judging: all scoring examples from the spec are unit tests
- [x] 5. Rider: one sculpted, skinned body with springs and hand and foot placement
- [x] 6. Cinematic pass on Last Light: six layers, each with an on and off switch in `?debug=1`
- [x] 7. Replays, ghost, slow motion, butters
- [x] 8. More parks: every rail, roof and gap is proven reachable by a test
- [x] 9. Snowboard: own stance, handling, eight grabs and names
- [x] 10. Modes and menus: trail map, Contest, Daily Run, School, goals, locker, settings, gamepad, touch
- [x] 11. Final pass: performance, accessibility, README, screenshots, bug hunt

## Measured on a real laptop

AMD Radeon integrated graphics, 1080p, Medium, on the live site. 60 fps allows 16.7 ms per frame.

| Park | Graphics time per frame |
|---|---|
| Last Light | 13 to 15 ms |
| Longshadow | 12 to 14 ms |
| Ember Pipe | about 15 ms |
| Hollow Pines | 12 to 14 ms |
| Stormglass | 11 to 15 ms |
| Lantern Row | 12 to 14 ms |

The last three were timed on the graphics chip itself. The first three were worked out from the total frame time, on a slightly slower build.

In real time, Hollow Pines ran at a steady 60 fps. The first visit takes about 4 seconds to load a park while the browser prepares shaders, and later loads take 1 to 2 seconds.

## Not proven yet

- The frame rate on a phone.
- A real gamepad and real touch screen. Both pass browser tests with simulated input.
- Safari and Firefox.

## Next, if work continues

- Tune medals with real scores.
- Tune the five starred numbers in `src/config.ts` by feel.
