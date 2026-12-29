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

## Not proven yet

These need a real graphics card, a real phone or a real gamepad, which the build workspace did not have.

- Frame rate. Draw calls and triangles were counted instead (`node scripts/budget.mjs`).
- Gamepad feel and touch feel on real hardware.
- Safari and Firefox.

## Next, if work continues

- Tune medals with real scores.
- Tune the five starred numbers in `src/config.ts` by feel.
