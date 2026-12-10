import * as THREE from "three";
import { Vector3, Material } from "three";
import type { NoiseFunction3D } from "simplex-noise";
import { mesh } from "../marching/marchingCubes.ts";

/**
 * A chunk in the world.
 * 
 * The world is broken into chunks that can be indivually meshed to avoid remeshing the entire world,
 * this also allows us to make the world infinite but that is the responsibility of `World`.
 */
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
  /** The generated world-space surface height for each horizontal sample. */
  private surfaceHeights: Float32Array;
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
  constructor(
    worldPosition: Vector3,
    size: number,
    isolevel: number,
    material: Material,
  ) {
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
    this.surfaceHeights = new Float32Array(this.sampleSize ** 2);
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
              x * this.sampleSize * this.sampleSize + y * this.sampleSize + z;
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
    terrainHeight: number,
  ): void {
    /**
     * This function is rather complex and contains many magic numbers.
     *
     * The basic idea is that our world is a 3D grid of density values, where each value represents the density of the terrain at that
     * point. If the density is greater than the isolevel, then that point is considered to be "inside" the terrain, and if it is less
     * than the isolevel, then that point is considered to be "outside" the terrain.
     *
     * This matters for terrain generation, because even though marching cubes is doing the meshing we need to ensure,
     * that the density values we generate construct a terrain that is both interesting and playable.
     *
     * One approach to terrain generation is using a noise function, there are many approaches to how we apply
     * this noise function to the terrain.
     *
     * The simplest approach would be to directly pipe the `generator` noise function into the density values, but this would result in
     * very odd terrain with no real sense of scale, height or playability.
     *
     * Instead we use a different approach we iterate through the points in the chunk and sample the noise function at different scales
     * and then combine the results to create a more interesting terrain.
     *
     * We also need to use a bit of a different approach for caves and shafts, as we want to ensure that they are not too large or too
     * small, and that they are not too close to the surface.
     * We do this by using a different noise function for caves and shafts, and then combining the results with the terrain density
     * to create a more interesting cave system.
     *
     * I would have liked to better document my approach here and describe my process for deriving these numbers and the reasoning
     * behind them, but I don't have the time to do that right now.
     *
     * The general approach was I started with the simplest approach of just using the noise function directly, to prove marching cubes
     * was working. After I added 3 different noise functions to generate the main terrain features, one at a large scale which shaped
     * the main terrain (mountains, valleys, plains), one at a medium scale which added more detail to the terrain
     * (ridges, hills, small valleys), and one at a small scale which added fine detail to the terrain
     * (small bumps, rocks, a bit of noise to the surface).
     *
     * After this I initally experimented with caves, by choosing a different noise function at a certain world height, but this
     * resulted in major discontinuities in the terrain, so I added a fade function to the caves to ensure they only appeared below a
     * certain depth, and then I needed a way to get into the caves so I added shafts, which are a different noise function that only
     * appears below a certain depth and is not affected by the fade function.
     *
     * The final result is a terrain that is interesting and playable, with caves and shafts that are not too large or too small, and
     * that are not too close to the surface, and with a good sense of scale and height. However I still think there is a lot more work
     * that could be done here.
     *
     * There was some additional work to ensure that terrain was generated in a way where terrainHeight was the maximum height of
     * terrain to match the shader I made.
     *
     * Traditional games sometimes use an approach similar to what I have here however they often generate the terrain,
     * then carve the caves and shafts out of the terrain, which is a different approach to what I have done here,
     * however I think this is more interesting and results in more interesting terrain, as the caves and shafts are not just holes in
     * the terrain, but are actually part of the terrain itself.
     *
     *
     * I would like to experiment with this approach in the future, but for now this is what I have. There is also no reason I couldn't
     * use both.
     *
     * Sorry for my rant, I just figured this deserved some extra attention and context, as this is one of the more interesting parts of
     * the project.
     */
    // Generate the volumetric data for the chunk by sampling the terrain function at each point in the chunk.
    for (let localX = 0; localX <= this.size; localX++) {
      const worldX = this.position.x + localX;
      for (let localZ = 0; localZ <= this.size; localZ++) {
        const worldZ = this.position.z + localZ;
        // Sample the terrain function to determine the height at this point in the chunk.
        const continental =
          (generator(worldX * 0.0025, 0, worldZ * 0.0025) + 1) * 0.5;
        const mountainMass =
          (generator(worldX * 0.007, 31, worldZ * 0.007) + 1) * 0.5;
        const ridges = Math.pow(
          1 - Math.abs(generator(worldX * 0.018, 73, worldZ * 0.018)),
          1.35,
        );
        const fineDetail =
          (generator(worldX * 0.065, 119, worldZ * 0.065) + 1) * 0.5;
        const heightFraction =
          0.1 +
          continental * 0.18 +
          mountainMass * 0.38 +
          ridges * 0.26 +
          fineDetail * 0.08;
        const surfaceHeight = terrainHeight * heightFraction;
        this.surfaceHeights[localX * this.sampleSize + localZ] = surfaceHeight;
        const caveWidth =
          0.1 +
          (generator(worldX * 0.012, 97, worldZ * 0.012) + 1) * 0.5 * 0.08;
        const shaftHorizontal =
          0.84 - generator(worldX * 0.018, 131, worldZ * 0.018);

        for (let localY = 0; localY <= this.size; localY++) {
          const worldY = this.position.y + localY;
          // Sample the terrain function to determine the density at this point in the chunk.
          const terrainDensity = surfaceHeight - worldY;

          const depthBelowSurface = surfaceHeight - worldY;

          const caveNoise = generator(
            worldX * 0.026,
            worldY * 0.035,
            worldZ * 0.026,
          );
          const rawCaveDensity = Math.abs(caveNoise) - caveWidth;
          const caveFadeProgress = Math.max(
            0,
            Math.min(1, (depthBelowSurface - 4) / 4),
          );
          // Fade into the caves as we go deeper below the surface, so that they don't appear too close to the surface.
          const caveFade =
            caveFadeProgress * caveFadeProgress * (3 - 2 * caveFadeProgress);
          const caveDensity = 1 + (rawCaveDensity - 1) * caveFade;

          const shaftDepth = Math.max(
            -depthBelowSurface,
            depthBelowSurface - 24,
          );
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
      localX < 0 ||
      localX >= this.sampleSize ||
      localY < 0 ||
      localY >= this.sampleSize ||
      localZ < 0 ||
      localZ >= this.sampleSize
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
  public editDensity(
    localX: number,
    localY: number,
    localZ: number,
    density: number,
  ): void {
    if (
      localX < 0 ||
      localX >= this.sampleSize ||
      localY < 0 ||
      localY >= this.sampleSize ||
      localZ < 0 ||
      localZ >= this.sampleSize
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

    // Generate the surface height attribute for the mesh. This is used to color the mesh based on the height of the surface. We do this by bilinearly interpolating the surface heights at the four corners of each quad in the mesh. This is done by first determining which quad each vertex belongs to, and then interpolating between the four corner heights based on the vertex's local position within the quad.
    // NOTE: This is a really really hacky and bad way of doing this but it does technically work. A better way would be to generate the surface height attribute during the mesh generation process, but that would require a lot of changes to the marching cubes implementation and is not worth it for this project.
    const surfaceHeightAttribute = new Float32Array(positions.length / 3);
    for (let vertex = 0; vertex < surfaceHeightAttribute.length; vertex++) {
      const positionOffset = vertex * 3;
      // Determine which quad the vertex belongs to by finding the local x and z coordinates of the vertex within the chunk. We can do this by flooring the local x and z coordinates to get the lower corner of the quad, and then clamping them to the chunk size to ensure they are within bounds.
      const localX = positions[positionOffset];
      const localZ = positions[positionOffset + 2];
      const x0 = Math.floor(localX);
      const z0 = Math.floor(localZ);
      const x1 = Math.min(x0 + 1, this.size);
      const z1 = Math.min(z0 + 1, this.size);
      const xBlend = localX - x0;
      const zBlend = localZ - z0;
      const h00 = this.surfaceHeights[x0 * this.sampleSize + z0];
      const h01 = this.surfaceHeights[x0 * this.sampleSize + z1];
      const h10 = this.surfaceHeights[x1 * this.sampleSize + z0];
      const h11 = this.surfaceHeights[x1 * this.sampleSize + z1];
      const lowerHeight = h00 + (h01 - h00) * zBlend;
      const upperHeight = h10 + (h11 - h10) * zBlend;
      surfaceHeightAttribute[vertex] =
        lowerHeight + (upperHeight - lowerHeight) * xBlend;
    }

    // If the chunk does not already have a mesh, then create one.
    if (this.mesh == null) {
      this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      this.add(this.mesh);
    }

    // Update the mesh's geometry with the new positions and compute the vertex normals for lighting.
    this.mesh.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    this.mesh.geometry.setAttribute(
      "surfaceHeight",
      new THREE.BufferAttribute(surfaceHeightAttribute, 1),
    );
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingBox();
    this.mesh.geometry.computeBoundingSphere();

    // The chunk is no longer dirty
    this.isDirty = false;
  }
}
