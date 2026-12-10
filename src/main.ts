import * as THREE from "three";
import { FirstPersonControls } from "./fpsControls.ts";

import { World } from "./world.ts";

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
camera.position.set(75, 20, 70);
camera.lookAt(75, 10, 30);
const controls = new FirstPersonControls(
  camera,
  renderer.domElement,
  5
);

// Lights
scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x4a4034, 1.5));

const sun = new THREE.DirectionalLight(0xfff1d6, 2.5);
sun.position.set(-30, 60, 35);
scene.add(sun);

// Fill our scene
const world = new World(16, 16, 5);

const material = new THREE.ShaderMaterial({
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

const worldObject = new THREE.Object3D();
scene.add(worldObject);

// Animation loop
let playerPosition = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();
const animate = (time: number) => {
  // Update the camera controller
  clock.update(time);
  controls.update(clock.getDelta());

  // Update the world
  world.setPlayerPosition(camera.getWorldPosition(playerPosition));
  
  // Render the world
  world.update();
  const meshes = world.getRenderChunks(material);
  for (const mesh of meshes) {
    // TODO: Evict old meshes from the scene
    if (!worldObject.children.includes(mesh))
    worldObject.add(mesh);
  }
  for (const mesh of worldObject.children) {
    if (!meshes.includes(mesh as THREE.Mesh)) {
      worldObject.remove(mesh);
      (mesh as THREE.Mesh).geometry.dispose();
    }
  }
  

  // Render the scene
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(animate);
