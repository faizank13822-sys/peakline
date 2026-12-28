/** Cosmetics. Everything is unlocked by riding: medals and goals, never money. */
import type { Deck } from './gear';
import type { Look } from './rig';

export interface Item<T> { id: string; name: string; need: number; v: T }
/** `need` is how many medals plus goals the player must have earned. */
export const JACKETS: Item<Pick<Look, 'jacketA' | 'jacketB' | 'jacketC' | 'cut' | 'pants' | 'pantsB' | 'buff'>>[] = [
  { id: 'ember', name: 'Ember Shell', need: 0, v: { jacketA: '#c8431f', jacketB: '#1b2b33', jacketC: '#f0a24a', cut: 0, pants: '#2b3137', pantsB: '#15191d', buff: '#20282d' } },
  { id: 'glacier', name: 'Glacier Pullover', need: 0, v: { jacketA: '#d9dcd6', jacketB: '#2f6f7c', jacketC: '#123640', cut: 1, pants: '#3a4a44', pantsB: '#1f2a27', buff: '#c9b08a' } },
  { id: 'dune', name: 'Dune Anorak', need: 2, v: { jacketA: '#b48a55', jacketB: '#5b4630', jacketC: '#e9d9b8', cut: 2, pants: '#20262b', pantsB: '#0f1215', buff: '#7a2d1c' } },
  { id: 'nightfall', name: 'Nightfall Jacket', need: 5, v: { jacketA: '#2f2747', jacketB: '#51437a', jacketC: '#f08a4a', cut: 0, pants: '#16181f', pantsB: '#2f2747', buff: '#f08a4a' } },
  { id: 'signal', name: 'Signal Stripe', need: 8, v: { jacketA: '#17323b', jacketB: '#e8b23c', jacketC: '#e8b23c', cut: 3, pants: '#6d6a60', pantsB: '#34322d', buff: '#17323b' } },
  { id: 'pine', name: 'Pinewood Coat', need: 12, v: { jacketA: '#24483b', jacketB: '#122620', jacketC: '#d9c7a0', cut: 2, pants: '#8a7a5f', pantsB: '#4b4233', buff: '#0f1c18' } },
  { id: 'whiteout', name: 'Whiteout Shell', need: 18, v: { jacketA: '#eceae4', jacketB: '#eceae4', jacketC: '#1c2226', cut: 1, pants: '#e3e0d8', pantsB: '#1c2226', buff: '#1c2226' } },
  { id: 'lastlight', name: 'Last Light', need: 26, v: { jacketA: '#e4572e', jacketB: '#ff9a3c', jacketC: '#3a2e4f', cut: 1, pants: '#3a2e4f', pantsB: '#201a2d', buff: '#ff9a3c' } },
];
export const HELMETS: Item<Pick<Look, 'helmet' | 'helmetB'>>[] = [
  { id: 'slate', name: 'Slate', need: 0, v: { helmet: '#20282d', helmetB: '#20282d' } },
  { id: 'bone', name: 'Bone', need: 0, v: { helmet: '#dcd8cc', helmetB: '#222' } },
  { id: 'rust', name: 'Rust', need: 3, v: { helmet: '#a33d1d', helmetB: '#222' } },
  { id: 'lichen', name: 'Lichen', need: 7, v: { helmet: '#5f7a63', helmetB: '#222' } },
  { id: 'violet', name: 'Violet Hour', need: 14, v: { helmet: '#4a3b6b', helmetB: '#222' } },
  { id: 'brass', name: 'Brass', need: 22, v: { helmet: '#c79a3f', helmetB: '#222' } },
];
export const GOGGLES: Item<Pick<Look, 'lens' | 'frame'>>[] = [
  { id: 'amber', name: 'Amber', need: 0, v: { lens: '#e08a3a', frame: '#101417' } },
  { id: 'teal', name: 'Teal', need: 0, v: { lens: '#3fa7a5', frame: '#e7e3d8' } },
  { id: 'steel', name: 'Steel', need: 4, v: { lens: '#aab7c4', frame: '#101417' } },
  { id: 'magma', name: 'Magma', need: 10, v: { lens: '#d8452a', frame: '#1b1b1f' } },
  { id: 'aurora', name: 'Aurora', need: 20, v: { lens: '#7bd0a0', frame: '#3a2e4f' } },
];
export const SKIS: Item<Deck>[] = [
  { id: 'ridge', name: 'Ridge 178', need: 0, v: { base: '#122a33', mark: '#5fa3a8', accent: '#ff9a3c', pattern: 0 } },
  { id: 'contour', name: 'Contour 180', need: 1, v: { base: '#efe6d4', mark: '#2c5560', accent: '#e4572e', pattern: 1 } },
  { id: 'split', name: 'Halfday 176', need: 6, v: { base: '#e4572e', mark: '#201a2d', accent: '#ffe9d2', pattern: 2 } },
  { id: 'chevron', name: 'Runner 182', need: 11, v: { base: '#24483b', mark: '#d9c7a0', accent: '#e8b23c', pattern: 3 } },
  { id: 'dark', name: 'Night Shift 184', need: 17, v: { base: '#16142a', mark: '#c9d4ff', accent: '#ff9a3c', pattern: 4 } },
];
export const BOARDS: Item<Deck>[] = [
  { id: 'bcontour', name: 'Topo 154', need: 0, v: { base: '#0e2a33', mark: '#5fa3a8', accent: '#ff9a3c', pattern: 1 } },
  { id: 'bridge', name: 'Skyline 156', need: 1, v: { base: '#ffe9d2', mark: '#e4572e', accent: '#3a2e4f', pattern: 0 } },
  { id: 'bsplit', name: 'Two Tone 158', need: 6, v: { base: '#24483b', mark: '#e8b23c', accent: '#f4efe2', pattern: 2 } },
  { id: 'bchev', name: 'Signal 155', need: 11, v: { base: '#1c2226', mark: '#d8452a', accent: '#f4efe2', pattern: 3 } },
  { id: 'bdark', name: 'Starfield 157', need: 17, v: { base: '#1a1533', mark: '#e6e9ff', accent: '#ff9a3c', pattern: 4 } },
];
export const POLES: Item<{ pole: string }>[] = [
  { id: 'alloy', name: 'Alloy', need: 0, v: { pole: '#c8d0d4' } },
  { id: 'black', name: 'Carbon', need: 2, v: { pole: '#22272b' } },
  { id: 'orange', name: 'Hazard', need: 9, v: { pole: '#e4572e' } },
  { id: 'gold', name: 'Gold', need: 19, v: { pole: '#d6a63f' } },
];
export interface Outfit { jacket: string; helmet: string; goggles: string; ski: string; board: string; poles: string }
export const DEFAULT_OUTFIT: Outfit = { jacket: 'ember', helmet: 'slate', goggles: 'amber', ski: 'ridge', board: 'bcontour', poles: 'alloy' };
const pick = <T>(list: Item<T>[], id: string): T => (list.find((i) => i.id === id) ?? list[0]).v;
export function lookOf(o: Outfit): Look {
  return { ...pick(JACKETS, o.jacket), ...pick(HELMETS, o.helmet), ...pick(GOGGLES, o.goggles), ski: pick(SKIS, o.ski), board: pick(BOARDS, o.board), pole: pick(POLES, o.poles).pole, glove: '#1d2226', boot: '#d5d2c6' };
}
