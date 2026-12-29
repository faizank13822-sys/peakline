# Decisions

Choices made where the spec left room, and why.

## Setup

- The GitHub repo was created by hand on github.com, because the workspace the game was built in is not allowed to create repos. Pages is set to deploy from GitHub Actions.
- `SIM_VERSION` is 4. It went up each time ground handling changed after a build was already live, so replays from those early builds are flagged as older physics.

## Controls and feel

- The start gate waits for a first key press, so nobody rolls away while reading.
- Steering eases in over the first ten metres, so riders never clip the start hut.
- W and S do double duty. A key held for more than about 0.6 seconds before the lip counts as riding (tuck or brake). A fresh press near the lip counts as a flip.
- Braking is ignored and carving is softened on a kicker ramp, so holding S for a backflip does not kill the speed needed to clear the gap.
- Leaving the lip with no key held still allows a plain spin or flip. The first key pressed in the air starts it at 80 percent strength. Off-axis tricks need the keys held at the lip.
- With no keys pressed, the rider drifts gently toward the middle of the run. Next to a stop, the ski tips drift back downhill, so nobody gets stranded across the slope.
- A held turn runs out across the hill (76 degrees) and stops there. Without that limit, new players swung round to face uphill and stalled.
- Going out of bounds puts the rider down level with where they left, on the edge of the groomed run and already rolling.
- On a rail, a tap of A or D is balance and a hold is a quarter turn.
- A rider who leaves a rail sideways squares up on the way out.
- Lessons begin with a rolling start, so each one reaches its kicker at the right speed.

## Tricks and judging

- Air off a kicker is scored when it lasts at least 0.5 seconds or turns at least 180 degrees. Tiny hops do not become links.
- Pipe spins include the half turn that riding back down the wall needs, the same way riders count them.
- A feature that has already paid four times pays nothing at all, including the 500 for a clean landing. Links worth nothing do not raise the line multiplier.
- A rider's body turns through the arc of the jump to meet the landing. Only extra rotation counts as a flip.
- Medal scores for Last Light are the ones in the spec. The other parks were set by running bots of different skill down each one (`npx tsx scripts/medals.ts`) and leaving gold well above what a bot reaches with single tricks. Longshadow and Lantern Row were lowered after that check. Real players may show that they need another pass.

## Parks

- Hollow Pines is about 2.1 km long and Stormglass about 2.8 km.
- Side walls of park kickers and roofs crash a rider above 20 km/h of sideways speed. Natural rolls and cliff edges blend into the slope and are more forgiving.
- Rail ramps are short, so a rider can line up late.
- House fronts in Lantern Row are solid. They turn a rider back into the street instead of sending them out of bounds.
- The run at Stormglass finishes 40 metres out on the frozen lake.

## Picture

- Shadows use one long shadow map for the whole mountain, drawn once when the park loads, plus a small sharp one that follows the rider. The spec suggested cascades. This gives still shadows that never shimmer, and it costs far less per frame.
- Tone mapping is AgX, because it keeps sunset colour in bright snow better than ACES does.
- The field of view numbers in the spec (62 to 80) are vertical degrees.
- Far trees are photographs of the near trees, taken when the park loads. Far boulders and far ground use simpler shapes, and shutters, icicles and railings on houses are only drawn up close.
- Each quality level has a pixel budget as well as a sharpness limit. Medium never draws more than a 1080p screen holds, so small, dense laptop screens stay fast.
- Only the lamps nearest the rider are real lights (1 on Low, 2 on Medium, 4 on High), and parks in daylight have none. Every other lamp is painted glow.
- Trees use matt shading and one shadow sample, because thousands of overlapping boughs were the most expensive thing on screen.
- In first person, anything closer than an arm's length is left out, or the rider's own jacket fills the screen.

## Replays

- Replay controls slide away after three seconds without input, and come back at the first touch.
- Clips record the picture and sound of the game, without the controls on screen. Tracks added to `public/music` are not part of a clip.
