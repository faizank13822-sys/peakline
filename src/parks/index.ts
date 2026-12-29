import type { ParkDef } from './builder';
import { emberPipe } from './ember-pipe';
import { hollowPines } from './hollow-pines';
import { lanternRow } from './lantern-row';
import { lastLight } from './last-light';
import { longshadow } from './longshadow';
import { stormglass } from './stormglass';

/** One mountain, six parks. Adding another means adding one file and one line here. */
export const PARKS: ParkDef[] = [lastLight, emberPipe, longshadow, hollowPines, stormglass, lanternRow];
