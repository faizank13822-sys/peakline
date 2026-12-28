/** Trick names, read from what the body did. Nothing in here knows which keys were pressed. */
import type { Discipline } from '../sim/types';
import type { AirLink, RailLink } from './judge';

export interface Reading {
  name: string;
  /** Two tricks with the same key are the same trick for the variety rule. */
  key: string;
  family: string;
  spin: number; inversions: number; dir: number;
}

const MULTI = ['', '', 'DOUBLE ', 'TRIPLE ', 'QUAD '];
const multi = (n: number) => MULTI[Math.min(n, 4)];

export function readAir(l: AirLink, discipline: Discipline = 'ski', goofy = false): Reading {
  const step = l.onRail || l.offRail ? 90 : 180;
  const spin = Math.round(Math.abs(l.spin) / step) * step;
  const inversions = Math.round(Math.abs(l.flip) / 360);
  const dir = spin === 0 ? 0 : Math.sign(l.spin);
  const way = dir > 0 ? 'LEFT' : 'RIGHT';
  const off = l.axis === 'cork' || l.axis === 'bio' || l.axis === 'flat';
  let family: string;
  if (inversions === 0) family = spin === 0 ? 'air' : 'spin';
  else if (off && spin > 0) family = l.axis;
  else family = l.axis === 'back' || l.axis === 'cork' ? 'back' : l.axis === 'front' || l.axis === 'bio' ? 'front' : 'side';

  const place = l.onRail ? 'on' : l.offRail ? 'off' : l.feature;
  const key = `${family}:${dir}:${l.sw ? 'sw' : 'fwd'}:${place}`;

  // Regular riders face right of travel, so opening to the left is frontside. Goofy and switch each flip that.
  const frontside = (dir > 0) !== (goofy !== l.sw);
  let stance = l.sw ? 'SWITCH ' : '';
  let side = ` ${way}`;
  if (discipline === 'board' && spin > 0) {
    side = '';
    stance = l.sw ? (frontside ? 'CAB ' : 'SWITCH BS ') : frontside ? 'FS ' : 'BS ';
    if (l.sw && frontside && spin === 180 && inversions === 0) stance = 'HALF CAB';
  }
  let name: string;
  if (place === 'on' || place === 'off') {
    const tail = place === 'on' ? ' ON' : ' OFF';
    if (inversions > 0) name = stance + multi(inversions) + flipName(family, discipline) + tail;
    else name = spin === 0 ? 'HOP' : (l.sw ? 'SWITCH ' : '') + spin + tail;
  } else if (family === 'air') name = l.feature === 'snow' ? 'HOP' : (l.sw ? 'SWITCH ' : '') + 'STRAIGHT AIR';
  else if (family === 'spin') name = stance === 'HALF CAB' ? stance : `${stance}${spin}${side}`;
  else if (off && spin > 0) {
    const word = l.axis === 'cork' ? 'CORK' : l.axis === 'bio' ? 'BIO' : 'FLATSPIN';
    name = `${stance}${multi(inversions)}${word} ${spin}${side}`;
  } else name = `${l.sw ? 'SWITCH ' : ''}${multi(inversions)}${flipName(family, discipline)}`;

  const grabs = l.grabs.filter((g) => g.hold >= 0.3 - 1e-6);
  if (grabs.length) name += ' + ' + grabs.map((g) => g.id.toUpperCase()).join(' + ');
  return { name, key, family, spin, inversions, dir };
}

function flipName(family: string, discipline: Discipline): string {
  if (family === 'back' || family === 'cork') return discipline === 'board' ? 'WILDCAT' : 'BACKFLIP';
  if (family === 'front' || family === 'bio') return discipline === 'board' ? 'TAMEDOG' : 'FRONTFLIP';
  return 'SIDEFLIP';
}

export function readRail(l: RailLink): Reading {
  const word = l.quarters >= 4 ? 'SURFACE SPIN' : l.quarters > 0 ? 'SWITCH-UP' : l.sideways ? 'SLIDE' : 'STRAIGHT SLIDE';
  return {
    name: `${word} ${l.seconds.toFixed(1)}s`,
    key: `rail:${l.sideways ? 'side' : 'flat'}:${l.sw ? 'sw' : 'fwd'}:${l.quarters > 0 ? 'turn' : 'hold'}`,
    family: 'rail', spin: 0, inversions: 0, dir: 0,
  };
}

const NTH = ['', '', '2ND', '3RD', '4TH'];
/** Plain-language notes such as "2ND TIME, 65%" and "2ND HIT, 50%". */
export function payNote(seen: number, repeat: number, hitNo: number, hit: number): string[] {
  const out: string[] = [];
  if (seen > 0) out.push(`${NTH[Math.min(4, seen + 1)]} TIME, ${Math.round(repeat * 100)}%`);
  if (hitNo > 0) out.push(hit > 0 ? `${NTH[hitNo + 1]} HIT, ${Math.round(hit * 100)}%` : 'FEATURE SPENT, 0%');
  return out;
}
