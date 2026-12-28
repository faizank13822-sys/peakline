import * as THREE from 'three';
import { buildPark } from './parks/builder';
import { PARKS } from './parks/index';
import { Stage } from './render/stage';
import './ui/style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const q = new URLSearchParams(location.search);
const stage = new Stage(canvas);
stage.setQuality((q.get('q') as 'low') ?? 'medium');
const park = buildPark(PARKS.find((p) => p.id === (q.get('park') ?? 'last-light'))!);
stage.setPark(park);
const c = park.course, focus = new THREE.Vector3();
(window as unknown as Record<string, unknown>).view = (d: number, u: number, h: number, look: number, side = 0, down = 0) => {
  const x = c.centre(d) + u; stage.camera.position.set(x, c.height(x, -d) + h, -d);
  const lx = c.centre(d + look) + side; stage.camera.lookAt(lx, c.height(lx, -(d + look)) + h * 0.6 + down, -(d + look));
  focus.set(c.centre(d + 6), c.height(c.centre(d + 6), -(d + 6)), -(d + 6));
  stage.render(0.016, focus);
};
(window as unknown as Record<string, unknown>).stage = stage;
(window as unknown as { view: (...a: number[]) => void }).view(30, 2, 3, 40);
document.body.dataset.ready = '1';
