import * as THREE from 'three';
import type { QUALITY } from '../config';
import type { Park } from '../parks/builder';

export class Props {
  readonly group = new THREE.Group();
  readonly dressing = new THREE.Group();
  readonly air = new THREE.Group();
  constructor(readonly park: Park, readonly q: (typeof QUALITY)['low']) { this.group.add(this.dressing, this.air); }
  update(_dt: number, _cam: THREE.PerspectiveCamera, _lamps: THREE.PointLight[], _focus: THREE.Vector3): void {}
  reflect(_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _k: number): void {}
  dispose(): void {}
}
