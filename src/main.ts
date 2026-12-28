import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './ui/style.css';
import { TITLE } from './config';
import { Game } from './game';
import { h } from './ui/dom';

document.title = TITLE;
const ui = document.querySelector<HTMLElement>('#ui')!, canvas = document.querySelector<HTMLCanvasElement>('#view')!;

async function boot(): Promise<void> {
  // Signs on the mountain are painted with these fonts, so have them ready first.
  await Promise.all(['600 20px "Barlow Condensed"', '500 20px "Barlow Condensed"'].map((f) => document.fonts.load(f).catch(() => [])));
  const game = new Game(ui, canvas);
  game.start();
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') (await import('./testing')).attach(game);
}
boot().catch((e: unknown) => {
  console.error(e);
  ui.replaceChildren(h('div', { class: 'fail', role: 'alert' }, h('h1', {}, TITLE), h('p', {}, 'The game could not start. It needs a browser with WebGL 2 and hardware graphics switched on.'), h('p', { class: 'fine' }, String((e as Error)?.message ?? e))));
});
