import * as THREE from "three";
import { Vector3, Material } from "three";
import type { NoiseFunction3D } from "simplex-noise";
import { mesh } from "../marching/marchingCubes.ts";

/** A chunk in the world. */
export default class Chunk extends THREE.Object3D {
  /** The number of grid cells along each chunk dimension. */
  public readonly size: number;
  /** The number of density samples along each chunk dimension, including shared boundary samples. */
  public readonly sampleSize: number;
  /** The isolevel to use when generating the mesh. */
  private isolevel: number;
  /** The material to use for the chunk's mesh. */
  private material: Material;
  /** The volumetric point cloud data for the chunk. */
  private data: Float32Array;
  /** Whether the chunk is dirty. */
  private isDirty: boolean;
  /** The mesh for the chunk. */
  private mesh: THREE.Mesh | null = null;

  /** Debug: The chunk boundary. */
  private DebugChunkBoundary: THREE.Object3D | null = null;
  /** Debug: The point cloud. */
  private DebugPointCloud: THREE.Points | null = null;

  /**
   * Constructs a brand new chunk.
   *
   * @param worldPosition The world position of the chunk, used to generate the terrain.
   * @param size The number of grid cells along each chunk dimension.
   * @param isolevel The isolevel to use when generating the mesh.
   * @param material The material to use for the chunk's mesh.
   */
  constructor(worldPosition: Vector3, size: number, isolevel: number, material: Material) {
    super();
    // Set the chunk's position in the world
    this.position.copy(worldPosition);
    // Chunk properties
    this.size = size;
    this.sampleSize = size + 1;
    this.isolevel = isolevel;
    // Rendering data
    this.material = material;
    // Terrain data
    this.data = new Float32Array(this.sampleSize ** 3);
    this.isDirty = true;
  }

  // Debug API - Public
  public shouldDebugRenderChunkBoundaries(shouldRender: boolean): void {
    if (!shouldRender && this.DebugChunkBoundary != null) {
      // Remove the bounding box from the chunk
      this.remove(this.DebugChunkBoundary);
      this.DebugChunkBoundary = null;
    } else if (shouldRender && this.DebugChunkBoundary == null) {
      // Create a bounding box
      const box = new THREE.Box3(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(this.size, this.size, this.size),
      );
      const helper = new THREE.Box3Helper(box, 0xffff00);
      this.DebugChunkBoundary = helper;
      this.add(helper);
    }
  }
  public shouldDebugRenderPointCloud(shouldRender: boolean): void {
    if (!shouldRender && this.DebugPointCloud != null) {
      // Remove the point cloud from the chunk
      this.remove(this.DebugPointCloud);
      this.DebugPointCloud = null;
    } else if (shouldRender && this.DebugPointCloud == null) {
      // Create a point cloud from the chunk's data
      // NOTE: This isn't very efficent but in terms of debugging it doesn't matter too much, we essentailly iterate over the entire scalar field and create a point for each non-zero density value.
      const densities: number[] = [];
      const positions: number[] = [];
      for (let x = 0; x < this.sampleSize; x++) {
        for (let y = 0; y < this.sampleSize; y++) {
          for (let z = 0; z < this.sampleSize; z++) {
            const index =
              x * this.sampleSize * this.sampleSize +
              y * this.sampleSize +
              z;
            const density = this.data[index];

            if (density > this.isolevel) {
              positions.push(x, y, z);
              densities.push(density);
            }
          }
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(positions, 3),
      );
      geometry.setAttribute(
        "density",
        new THREE.Float32BufferAttribute(densities, 1),
      );
      // NOTE: This material is a bit of a quick way of giving each point a size and color based on it's density value. It is not very efficient but it is good enough for debugging purposes.
      const material = new THREE.ShaderMaterial({
        transparent: true,
        vertexShader: `
          attribute float density;
          varying float vDensity;

          void main() {
            vDensity = density;

            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            float viewDistance = max(1.0, -mvPosition.z);

            float intensity = clamp(density, 0.0, 1.0);
            gl_PointSize = (1.0 + intensity * 5.0) * (100.0 / viewDistance);
            gl_PointSize = clamp(gl_PointSize, 1.0, 8.0);

            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          varying float vDensity;

          void main() {
            float intensity = clamp(vDensity, 0.0, 1.0);
            vec3 color = mix(
              vec3(0.15, 0.25, 1.0),
              vec3(1.0, 0.75, 0.15),
              intensity
            );

            gl_FragColor = vec4(color, 0.9);
          }
        `,
      });

      const pointCloud = new THREE.Points(geometry, material);
      this.DebugPointCloud = pointCloud;
      this.add(pointCloud);
    }
  }
  public setDebugIsolevel(isolevel: number): void {
    this.isolevel = isolevel;
    this.isDirty = true;
    // Regenerate the point cloud if it is being renderered (force regeneration)
    if (this.DebugPointCloud != null) {
      this.remove(this.DebugPointCloud);
      this.DebugPointCloud = null;
      this.shouldDebugRenderPointCloud(true);
    }
  }

  /**
   * Generates the initial terrain for the chunk.
   *
   * @param generator The noise generator to use for terrain generation.
   * @param vec The world position of the chunk, used to sample the terrain function.
   */
  public generateInitialTerrain(
    generator: NoiseFunction3D,
    worldHeight: number,
  ): void {
    // TODO: Massively refactor this function to be much more efficient, more readable and less like two separate impls
    // Generate the volumetric data for the chunk by sampling the terrain function at each point in the chunk.
    for (let localX = 0; localX <= this.size; localX++) {
      const worldX = this.position.x + localX;
      for (let localZ = 0; localZ <= this.size; localZ++) {
        const worldZ = this.position.z + localZ;
        // Sample the terrain function to determine the height at this point in the chunk.
        const broadShape = generator(worldX * 0.0035, 0, worldZ * 0.0035) * 20;
        const mediumDetail = generator(worldX * 0.09, 31, worldZ * 0.09) * 4;
        const fineDetail = generator(worldX * 0.22, 73, worldZ * 0.22) * 0.5;
        const surfaceHeight =
          worldHeight * 0.6 + broadShape + mediumDetail + fineDetail;
        const shaftHorizontal =
          0.78 - generator(worldX * 0.055, 97, worldZ * 0.055);

        for (let localY = 0; localY <= this.size; localY++) {
          const worldY = this.position.y + localY;
          // Sample the terrain function to determine the density at this point in the chunk.
          const terrainDensity = surfaceHeight - worldY;

          const depthBelowSurface = surfaceHeight - worldY;

          // Existing cave field and surface fade.
          const caveNoise = generator(worldX * 0.035, worldY * 0.05, worldZ * 0.035);
          const rawCaveDensity = Math.abs(caveNoise) - 0.18;
          const caveFade = Math.max(0, Math.min(1, (depthBelowSurface - 2) / 6));
          const caveDensity = 1 + (rawCaveDensity - 1) * caveFade;

          // Occasional vertical openings connecting the surface to deeper caves.
          const shaftDepth = Math.max(-depthBelowSurface, depthBelowSurface - 28);
          const shaftDensity = Math.max(shaftHorizontal, shaftDepth);

          const density = Math.min(terrainDensity, caveDensity, shaftDensity);
          this.data[
            localX * this.sampleSize * this.sampleSize +
              localY * this.sampleSize +
              localZ
          ] = density;
        }
      }
    }
    // The data has changed so the chunk is dirty and needs to be re-meshed.
    this.isDirty = true;
  }

  // Density API - Public
  /** Gets the density at a local sample position. */
  public getDensity(localX: number, localY: number, localZ: number): number {
    if (
      localX < 0 || localX >= this.sampleSize ||
      localY < 0 || localY >= this.sampleSize ||
      localZ < 0 || localZ >= this.sampleSize
    ) {
      throw new RangeError("Local density position is outside the chunk.");
    }

    const index =
      localX * this.sampleSize * this.sampleSize +
      localY * this.sampleSize +
      localZ;
    return this.data[index];
  }

  /** Sets the density at a local sample position. */
  public editDensity(localX: number, localY: number, localZ: number, density: number): void {
    if (
      localX < 0 || localX >= this.sampleSize ||
      localY < 0 || localY >= this.sampleSize ||
      localZ < 0 || localZ >= this.sampleSize
    ) {
      throw new RangeError("Local density position is outside the chunk.");
    }

    const index =
      localX * this.sampleSize * this.sampleSize +
      localY * this.sampleSize +
      localZ;
    this.data[index] = density;

    // Mark the chunk as dirty since the density data has changed.
    this.isDirty = true;
  }

  /** Refresh the chunk's mesh based on its current data. */
  public update(): void {
    // If the mesh is not dirty, then it has already been generated
    if (!this.isDirty) return;

    // We use marching cubes to generate a mesh from the volumetric data.
    const positions = mesh(this.data, this.sampleSize, this.isolevel);

    // If the chunk does not already have a mesh, then create one.
    if (this.mesh == null) {
      this.mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        this.material,
      );
      this.add(this.mesh);
    }

    // Update the mesh's geometry with the new positions and compute the vertex normals for lighting.
    this.mesh.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingBox();
    this.mesh.geometry.computeBoundingSphere();

    // The chunk is no longer dirty
    this.isDirty = false;
  }
}