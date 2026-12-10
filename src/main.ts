import * as THREE from "three";
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { demo } from './marching.ts';

// Get the dom elements
const app = document.getElementById("app") as HTMLDivElement;

// Setup the renderer
const renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

// Setup our scene / camera
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(75, 75, 100);

// Setup OrbitControls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; // Adds smooth inertia to camera movements
controls.dampingFactor = 0.05;
controls.target.set(24, 24, 24);

// Lights
scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x4a4034, 1.5));

const sun = new THREE.DirectionalLight(0xfff1d6, 2.5);
sun.position.set(-30, 60, 35);
scene.add(sun);

// Fill our scene


demo(scene);
// Animation loop
const animate = (time: number) => {
  controls.update();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);
