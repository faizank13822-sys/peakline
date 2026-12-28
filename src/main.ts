import * as THREE from 'three';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0E2A33');
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
camera.position.set(0, 4, 14);
const hill = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#dfeef0' }));
hill.rotation.x = -Math.PI / 2 + 0.2;
scene.add(hill, new THREE.HemisphereLight('#5FA3A8', '#FFE9D2', 1));
renderer.setAnimationLoop(() => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});
