/** The Daily Run: the date picks a park and one featured trick. Works offline. */
import type { Featured } from '../judge/judge';
import type { ParkDef } from '../parks/builder';
import { rng } from '../sim/math';

const TRICKS: { f: Featured; min: number }[] = [
  { f: { label: '360', family: 'spin', spin: 360, inversions: 0, sw: false }, min: 0 }, { f: { label: '540', family: 'spin', spin: 540, inversions: 0, sw: false }, min: 0 },
  { f: { label: '720', family: 'spin', spin: 720, inversions: 0, sw: false }, min: 1 }, { f: { label: 'Switch 360', family: 'spin', spin: 360, inversions: 0, sw: true }, min: 0 },
  { f: { label: 'Backflip', family: 'back', spin: 0, inversions: 1, sw: false }, min: 0 }, { f: { label: 'Frontflip', family: 'front', spin: 0, inversions: 1, sw: false }, min: 0 },
  { f: { label: 'Sideflip', family: 'side', spin: 0, inversions: 1, sw: false }, min: 0 }, { f: { label: 'Cork 360', family: 'cork', spin: 360, inversions: 1, sw: false }, min: 0 },
  { f: { label: 'Cork 720', family: 'cork', spin: 720, inversions: 1, sw: false }, min: 1 }, { f: { label: 'Bio 540', family: 'bio', spin: 540, inversions: 1, sw: false }, min: 1 },
  { f: { label: 'Flatspin 540', family: 'flat', spin: 540, inversions: 1, sw: false }, min: 1 }, { f: { label: 'Double Cork 1080', family: 'cork', spin: 1080, inversions: 2, sw: false }, min: 2 },
];
export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function dailyFor(date: string, parks: ParkDef[]): { park: ParkDef; featured: Featured; seed: number } {
  let h = 2166136261; for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = rng(h); r(); const park = parks[Math.floor(r() * parks.length)];
  const big = park.track.some((t) => t.t === 'kick' && (t.size === 'large' || t.size === 'huge')) ? 2 : park.track.some((t) => t.t === 'kick' && t.size === 'medium') ? 1 : 0;
  // A pipe air already turns through 180 degrees, so flat 360s are the wrong ask there.
  const pool = TRICKS.filter((t) => t.min <= (park.pipe ? 1 : big) && !(park.pipe && t.f.family === 'side'));
  return { park, featured: pool[Math.floor(r() * pool.length)].f, seed: h % 100000 };
}
