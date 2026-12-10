// Initial port of the code here: https://paulbourke.net/geometry/polygonise/
import { Vector3 } from "three";
import { createNoise3D } from 'simplex-noise';

import edgeTable from "./edgeTable.json";
import triTable from "./triTable.json";

/** A triangle defined by three 3D points */
type Triangle = [Vector3, Vector3, Vector3];

/** A grid cell defines an equally spaced 3D volume with a scalar field at each corner (cube). */
type GridCell = {
  /** The eight points representing the corners of the grid cell */
  p: [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
  /** The eight values representing the scalar field at each corner of the grid cell */
  val: [number, number, number, number, number, number, number, number];
};
/**
 * Linearly interpolate the position where an isosurface cuts an edge between two vertices,
 * each with their own scalar value.
 *
 * @param isolevel The isolevel to use for the isosurface
 * @param p1 The first vertex of the edge
 * @param p2 The second vertex of the edge
 * @param valp1 The scalar value at the first vertex
 * @param valp2 The scalar value at the second vertex
 * @returns The interpolated position where the isosurface cuts the edge
 */
const interpVertex = (
  isolevel: number,
  p1: Vector3,
  p2: Vector3,
  valp1: number,
  valp2: number,
): Vector3 => {
  let start = p1;
  let end = p2;
  let startValue = valp1;
  let endValue = valp2;

  const p1ComesAfterP2 =
    p1.x > p2.x ||
    (p1.x === p2.x && p1.y > p2.y) ||
    (p1.x === p2.x && p1.y === p2.y && p1.z > p2.z);

  if (p1ComesAfterP2) {
    start = p2;
    end = p1;
    startValue = valp2;
    endValue = valp1;
  }

  const valueDelta = endValue - startValue;
  if (Math.abs(valueDelta) <= 0.00001) {
    return start.clone();
  }

  const t = (isolevel - startValue) / valueDelta;
  return start.clone().lerp(end, t);
};


/**
 * Given a grid cell and an isolevel, calculate the triangular facets required to represent
 * the isosurface through the cell.
 *
 * @param grid The grid cell to polygonise
 * @param isolevel The isolevel to use for the isosurface
 * @returns The triangles representing the isosurface through the grid cell, at maximum 5 triangles (15 vertices) per grid cell, 0 if the grid cell is entirely inside or outside of the isosurface
 */
const polygonise = (grid: GridCell, isolevel: number): Triangle[] => {
  // TODO: Figure out if the length is equivalent to the number of triangles generated, or if it is always 5.

  // Determine the index into the edge table which tells us which vertices are inside of the surface
  let cubeIndex = 0;
  if (grid.val[0] < isolevel) cubeIndex |= 1;
  if (grid.val[1] < isolevel) cubeIndex |= 2;
  if (grid.val[2] < isolevel) cubeIndex |= 4;
  if (grid.val[3] < isolevel) cubeIndex |= 8;
  if (grid.val[4] < isolevel) cubeIndex |= 16;
  if (grid.val[5] < isolevel) cubeIndex |= 32;
  if (grid.val[6] < isolevel) cubeIndex |= 64;
  if (grid.val[7] < isolevel) cubeIndex |= 128;

  // Check if the cube is entirely "inside" or "outside" of the surface
  if (edgeTable[cubeIndex] === 0) return [];

  // Find the vertices where the surface intersects the cube
  // TODO: Refactor this part
  let verlist: Vector3[] = new Array(12);
  if (edgeTable[cubeIndex] & 1)
    verlist[0] = interpVertex(isolevel, grid.p[0], grid.p[1], grid.val[0], grid.val[1]);
  if (edgeTable[cubeIndex] & 2)
    verlist[1] = interpVertex(isolevel, grid.p[1], grid.p[2], grid.val[1], grid.val[2]);
  if (edgeTable[cubeIndex] & 4)
    verlist[2] = interpVertex(isolevel, grid.p[2], grid.p[3], grid.val[2], grid.val[3]);
  if (edgeTable[cubeIndex] & 8)
    verlist[3] = interpVertex(isolevel, grid.p[3], grid.p[0], grid.val[3], grid.val[0]);
  if (edgeTable[cubeIndex] & 16)
    verlist[4] = interpVertex(isolevel, grid.p[4], grid.p[5], grid.val[4], grid.val[5]);
  if (edgeTable[cubeIndex] & 32)
    verlist[5] = interpVertex(isolevel, grid.p[5], grid.p[6], grid.val[5], grid.val[6]);
  if (edgeTable[cubeIndex] & 64)
    verlist[6] = interpVertex(isolevel, grid.p[6], grid.p[7], grid.val[6], grid.val[7]);
  if (edgeTable[cubeIndex] & 128)
    verlist[7] = interpVertex(isolevel, grid.p[7], grid.p[4], grid.val[7], grid.val[4]);
  if (edgeTable[cubeIndex] & 256)
    verlist[8] = interpVertex(isolevel, grid.p[0], grid.p[4], grid.val[0], grid.val[4]);
  if (edgeTable[cubeIndex] & 512)
    verlist[9] = interpVertex(isolevel, grid.p[1], grid.p[5], grid.val[1], grid.val[5]);
  if (edgeTable[cubeIndex] & 1024)
    verlist[10] = interpVertex(isolevel, grid.p[2], grid.p[6], grid.val[2], grid.val[6]);
  if (edgeTable[cubeIndex] & 2048)
    verlist[11] = interpVertex(isolevel, grid.p[3], grid.p[7], grid.val[3], grid.val[7]);

  // Create the triangle
  const triangles: Triangle[] = [];
  for (let i = 0; triTable[cubeIndex][i] != -1; i += 3) {
    triangles.push([
      verlist[triTable[cubeIndex][i]],
      verlist[triTable[cubeIndex][i + 1]],
      verlist[triTable[cubeIndex][i + 2]]
    ]);
  }

  return triangles;
};

// A simple demo

// Create a terrain value
const noise3D = createNoise3D();
const terrain = (
  x: number,
  y: number,
  z: number,
  worldHeight: number,
): number => {
  const broadShape = noise3D(x * 0.0035, 0, z * 0.0035) * 20;
  const mediumDetail = noise3D(x * 0.09, 31, z * 0.09) * 4;
  const fineDetail = noise3D(x * 0.22, 73, z * 0.22) * .5;

  const surfaceHeight =
    (worldHeight * 0.6) + broadShape + mediumDetail + fineDetail;
  const terrainDensity = surfaceHeight - y;

  const depthBelowSurface = surfaceHeight - y;

  // Existing cave field and surface fade.
  const caveNoise = noise3D(x * 0.035, y * 0.05, z * 0.035);
  const rawCaveDensity = Math.abs(caveNoise) - 0.18;
  const caveFade = Math.max(
    0,
    Math.min(1, (depthBelowSurface - 2) / 6),
  );
  const caveDensity = 1 + (rawCaveDensity - 1) * caveFade;

  // Occasional vertical openings connecting the surface to deeper caves.
  const shaftNoise = noise3D(x * 0.055, 97, z * 0.055);
  const shaftHorizontal = 0.78 - shaftNoise;
  const shaftDepth = Math.max(-depthBelowSurface, depthBelowSurface - 28);
  const shaftDensity = Math.max(shaftHorizontal, shaftDepth);

  return Math.min(terrainDensity, caveDensity, shaftDensity);;
};

// Create a grid which is a tightly packed evenly spaced 3D volume
type World = { size: number, height: number, data: Float32Array }; // size, worldData
const createWorld = (size: number, height: number, spacing: number): World => {
  const data = new Float32Array(size * height * size);
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < height; y++) {
      for (let z = 0; z < size; z++) {
        const index = x * size * height + y * size + z;
        data[index] = terrain(
          x * spacing,
          y * spacing,
          z * spacing,
          height * spacing,
        );
      }
    }
  }
  return { size, height, data };
}

const marchWorld = (world: World) => {
  const { size, height, data } = world;

  // March our grid cell through the world polygonising each cell
  const triangles: Triangle[] = [];
  for (let x = 0; x < size - 1; x++) {
    for (let y = 0; y < height - 1; y++) {
      for (let z = 0; z < size - 1; z++) {
        const cell: GridCell = {
          p: [
            new Vector3(x, y, z),
            new Vector3(x + 1, y, z),
            new Vector3(x + 1, y + 1, z),
            new Vector3(x, y + 1, z),
            new Vector3(x, y, z + 1),
            new Vector3(x + 1, y, z + 1),
            new Vector3(x + 1, y + 1, z + 1),
            new Vector3(x, y + 1, z + 1)
          ],
          val: [
            data[x * size * height + y * size + z],
            data[(x + 1) * size * height + y * size + z],
            data[(x + 1) * size * height + (y + 1) * size + z],
            data[x * size * height + (y + 1) * size + z],
            data[x * size * height + y * size + (z + 1)],
            data[(x + 1) * size * height + y * size + (z + 1)],
            data[(x + 1) * size * height + (y + 1) * size + (z + 1)],
            data[x * size * height + (y + 1) * size + (z + 1)]
          ]
        };
        const cellTriangles = polygonise(cell, 0);
        triangles.push(...cellTriangles);
      }
    }
  }
  return triangles;
}

// construct our world
const world = createWorld(250, 100, 1);
const triangles = marchWorld(world);

import * as THREE from 'three';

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
export const demo = (scene: THREE.Scene) => {
  const positions = new Float32Array(triangles.length * 9);
  let offset = 0;

  for (const triangle of triangles) {
    for (const vertex of triangle) {
      positions[offset++] = vertex.x;
      positions[offset++] = vertex.y;
      positions[offset++] = vertex.z;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3),
  );
  geometry.computeVertexNormals();

  scene.add(new THREE.Mesh(geometry, material));
}