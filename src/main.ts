import * as THREE from "three";
import Stats from "three/addons/libs/stats.module.js";

import FirstPersonController from "./engine/fpsController.ts";
import World from "./engine/world.ts";
import DebugMenu from "./debugMenu.ts";

// Initialize renderer
const app = document.getElementById("app") as HTMLDivElement;
const renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

// Create our pointer
const pointer = document.createElement("span");
pointer.classList.add("pointer");
app.appendChild(pointer);

// Initialize our menus
const statsMenu = new Stats();
statsMenu.showPanel(0); // 0: fps, 1: ms, 2: mb
app.appendChild(statsMenu.dom);
const debugMenu = new DebugMenu();
const chunkSize = 16;
const initialRenderDistance = debugMenu.getRenderDistance();

// Initialize our scene
const scene = new THREE.Scene();
const skyColor = new THREE.Color("#7894a3");
scene.background = skyColor;
scene.fog = new THREE.Fog(
  skyColor,
  initialRenderDistance * chunkSize * 0.75,
  initialRenderDistance * chunkSize,
);

// Initialize the camera and controls
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(75, 20, 70);
camera.lookAt(75, 10, 30);
const controls = new FirstPersonController(camera, renderer.domElement, 15);

// Initialize the world
scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x4a4034, 1.5)); // Add a hemisphere light to the scene
const sun = new THREE.DirectionalLight(0xfff1d6, 2.5); // Add a directional light to the scene
sun.position.set(-30, 60, 35);
scene.add(sun);

const terrainHeight = 16;
const world = new World(chunkSize, terrainHeight);
scene.add(world);

// Create some debug items
const debugHitSphere = new THREE.Mesh(
  new THREE.SphereGeometry(0.5, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0xff0000 }),
);
debugHitSphere.visible = false;
scene.add(debugHitSphere);

let mouseDownEvent: MouseEvent | null = null;

// Main animation loop
const clock = new THREE.Timer();
const animate = (time: number) => {
  statsMenu.begin();
  clock.update(time);

  // Update the camera controller
  controls.update(clock.getDelta());

  // Update the player position and world
  world.update(camera);

  // Update the debug menu
  world.shouldDebugRenderChunkBoundaries(debugMenu.getChunkBoundariesEnabled());
  world.shouldDebugRenderPointCloud(debugMenu.getPointCloudEnabled());
  const renderDistance = debugMenu.getRenderDistance();
  world.setDebugRenderDistance(renderDistance);
  const fog = scene.fog;
  if (fog instanceof THREE.Fog) {
    fog.near = renderDistance * chunkSize * 0.75;
    fog.far = renderDistance * chunkSize;
  }
  world.setDebugIsolevel(debugMenu.getIsolevel());

  // Editing the world
  if (
    mouseDownEvent !== null &&
    mouseDownEvent !== undefined &&
    (mouseDownEvent.button == 0 || mouseDownEvent.button == 2)
  ) {
    debugHitSphere.visible = false;
    // Determine operation
    let isAdding: boolean;
    if (mouseDownEvent.button === 0) isAdding = true;
    else if (mouseDownEvent.button === 2) isAdding = false;
    else return;
    // Cast a ray from the camera to the mouse position and find the intersection with the world
    const raycaster = new THREE.Raycaster();
    if (controls.isLocked) {
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    } else {
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((mouseDownEvent.clientX - rect.left) / rect.width) * 2 - 1,
        -((mouseDownEvent.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
    }
    const hits = raycaster.intersectObject(world, true);
    // If we didn't hit anything, then we don't need to do anything.
    if (hits.length <= 0) return;
    const hitPosition = hits[0].point;
    debugHitSphere.position.copy(hitPosition);
    debugHitSphere.visible = debugMenu.getHitSphereEnabled();
    // Edit the world
    world.editWorld(
      hitPosition,
      debugMenu.getEditStrength() * (isAdding ? 1 : -1),
      debugMenu.getEditRadius(),
    );
  }

  // Render the scene
  renderer.render(scene, camera);

  statsMenu.end();
};
renderer.setAnimationLoop(animate);

// Hooks for world editing events
renderer.domElement.addEventListener("mousedown", (event) => {
  mouseDownEvent = event;
});
renderer.domElement.addEventListener("mouseup", () => {
  mouseDownEvent = null;
});
renderer.domElement.addEventListener("mouseleave", () => {
  mouseDownEvent = null;
});

// Hooks for window resize events
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
