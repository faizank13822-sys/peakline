// node scripts/budget.mjs [parks] [levels]   Worst draw calls and triangles per park and quality, sampled down each run.
import { spawnSync } from 'node:child_process';
const js = "(()=>{let m=[0,0],r=P.game.stage.renderer.info.render;const L=P.game.park.course.length;for(let k=0;k<5;k++){const d=L*(.03+k*.2);P.look([d,0,2.5],[d+40,0,1.5],70);m[0]=Math.max(m[0],r.calls);m[1]=Math.max(m[1],r.triangles)}const i=P.game.stage.renderer.info.memory;return m[0]+' draws, '+Math.round(m[1]/1000)+'k triangles, '+i.textures+' textures'})()";
const only = process.argv[2]?.split(','), levels = process.argv[3]?.split(',') ?? ['low', 'medium', 'high'];
for (const park of only ?? ['last-light', 'ember-pipe', 'longshadow', 'hollow-pines', 'stormglass', 'lantern-row']) for (const quality of levels) {
  const r = spawnSync('node', ['scripts/shot.mjs', park, 'budget', js], { env: { ...process.env, SIZE: '640x360', SAVE: JSON.stringify({ v: 1, settings: { quality } }) }, encoding: 'utf8' });
  console.log(park.padEnd(13), quality.padEnd(7), /budget .*?"(.*)"/.exec(r.stdout)?.[1] ?? (r.stdout + r.stderr).slice(0, 300));
}
