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

// Initialize our menus
const statsMenu = new Stats();
statsMenu.showPanel(0); // 0: fps, 1: ms, 2: mb
renderer.domElement.appendChild(statsMenu.dom);
const debugMenu = new DebugMenu();

// Initialize our scene
const scene = new THREE.Scene();

// Initialize the camera and controls
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000,
);
camera.position.set(75, 20, 70);
camera.lookAt(75, 10, 30);
const controls = new FirstPersonController(camera, renderer.domElement, 5);

// Initialize the world
scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x4a4034, 1.5)); // Add a hemisphere light to the scene
const sun = new THREE.DirectionalLight(0xfff1d6, 2.5); // Add a directional light to the scene
sun.position.set(-30, 60, 35);
scene.add(sun);

const worldMaterial = new THREE.ShaderMaterial({
  uniforms: {
    soilColor: { value: new THREE.Color("#654321") },
    grassColor: { value: new THREE.Color("#4f8a3c") },
    rockColor: { value: new THREE.Color("#77766b") },
    peakColor: { value: new THREE.Color("#d8d2bd") },
  },
  vertexShader: `
    varying float vHeight;
    varying vec3 vNormal;

    void main() {
      vHeight = position.y;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 soilColor;
    uniform vec3 grassColor;
    uniform vec3 rockColor;
    uniform vec3 peakColor;

    varying float vHeight;
    varying vec3 vNormal;

    void main() {
      vec3 normal = normalize(vNormal);
      if (!gl_FrontFacing) normal = -normal;

      // Blend soil into grass, then rock, then pale peaks by elevation.
      float grassBlend = smoothstep(20.0, 28.0, vHeight);
      float rockBlend = smoothstep(43.0, 50.0, vHeight);
      float peakBlend = smoothstep(52.0, 58.0, vHeight);

      vec3 color = mix(soilColor, grassColor, grassBlend);
      color = mix(color, rockColor, rockBlend);
      color = mix(color, peakColor, peakBlend);

      // Expose rock on steep faces, even at lower elevations.
      float slope = 1.0 - abs(normal.y);
      float cliffBlend = smoothstep(0.35, 0.75, slope);
      color = mix(color, rockColor, cliffBlend * 0.35);

      // Soft directional shading to bring out the contours.
      vec3 lightDirection = normalize(vec3(-0.4, 0.8, 0.5));
      float diffuse = max(dot(normal, lightDirection), 0.0);
      float wrappedDiffuse = max((dot(normal, lightDirection) + 0.3) / 1.3, 0.0);
      float lighting = 0.28 + 0.72 * wrappedDiffuse;

      gl_FragColor = vec4(color * lighting, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
  side: THREE.DoubleSide,
});
const world = new World(16, 16, worldMaterial);
scene.add(world);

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
  world.setDebugRenderDistance(debugMenu.getRenderDistance());
  world.setDebugIsolevel(debugMenu.getIsolevel());

  // Render the scene
  renderer.render(scene, camera);

  statsMenu.end();
}
renderer.setAnimationLoop(animate);

// Hooks for window resize events
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});