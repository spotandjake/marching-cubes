import { Vector3, Mesh, Material } from "three";
import * as THREE from "three";
import type { NoiseFunction3D } from "simplex-noise";
import { createNoise3D } from "simplex-noise";
import { MarchingCubes } from "./march.ts";

// TODO: Documentation

// TODO: Find a good home for this
const terrain = (
  noise3D: NoiseFunction3D,
  x: number,
  y: number,
  z: number,
  surfaceHeight: number,
  shaftHorizontal: number,
): number => {
  const terrainDensity = surfaceHeight - y;

  const depthBelowSurface = surfaceHeight - y;

  // Existing cave field and surface fade.
  const caveNoise = noise3D(x * 0.035, y * 0.05, z * 0.035);
  const rawCaveDensity = Math.abs(caveNoise) - 0.18;
  const caveFade = Math.max(0, Math.min(1, (depthBelowSurface - 2) / 6));
  const caveDensity = 1 + (rawCaveDensity - 1) * caveFade;

  // Occasional vertical openings connecting the surface to deeper caves.
  const shaftDepth = Math.max(-depthBelowSurface, depthBelowSurface - 28);
  const shaftDensity = Math.max(shaftHorizontal, shaftDepth);

  return Math.min(terrainDensity, caveDensity, shaftDensity);
};

/** An internal key for a chunk in the world. */
type ChunkKey = string;
/** Computes a stable key for a chunk's integer coordinates. */
const convertVectorToKey = (vec: Vector3): ChunkKey =>
  `${vec.x},${vec.y},${vec.z}`;

/** A chunk in the world. */
export class Chunk {
  /** The number of grid cells along each chunk dimension. */
  public readonly size: number;
  /** The number of density samples along each chunk dimension, including shared boundary samples. */
  public readonly sampleSize: number;
  /** The volumetric point cloud data for the chunk. */
  private data: Float32Array;
  /** The chunks mesh. */
  private mesh: Mesh | null = null;

  /**
   * Constructs a brand new chunk.
   *
   * @param size The number of grid cells along each chunk dimension.
   */
  constructor(size: number) {
    this.size = size;
    this.sampleSize = size + 1;
    this.data = new Float32Array(this.sampleSize ** 3);
  }

  /**
   * Generates the initial terrain for the chunk.
   *
   * @param generator The noise generator to use for terrain generation.
   * @param vec The world position of the chunk, used to sample the terrain function.
   */
  public generateInitialTerrain(
    generator: NoiseFunction3D,
    vec: Vector3,
    worldHeight: number,
  ): void {
    for (let localX = 0; localX <= this.size; localX++) {
      const worldX = vec.x + localX;
      for (let localZ = 0; localZ <= this.size; localZ++) {
        const worldZ = vec.z + localZ;
        const broadShape = generator(worldX * 0.0035, 0, worldZ * 0.0035) * 20;
        const mediumDetail = generator(worldX * 0.09, 31, worldZ * 0.09) * 4;
        const fineDetail = generator(worldX * 0.22, 73, worldZ * 0.22) * 0.5;
        const surfaceHeight =
          worldHeight * 0.6 + broadShape + mediumDetail + fineDetail;
        const shaftHorizontal =
          0.78 - generator(worldX * 0.055, 97, worldZ * 0.055);

        for (let localY = 0; localY <= this.size; localY++) {
          const worldY = vec.y + localY;
          // Sample the terrain function to determine the density at this point in the chunk.
          const density = terrain(
            generator,
            worldX,
            worldY,
            worldZ,
            surfaceHeight,
            shaftHorizontal,
          );
          this.data[
            localX * this.sampleSize * this.sampleSize +
              localY * this.sampleSize +
              localZ
          ] = density;
        }
      }
    }
  }

  /** Get's the data for the chunk. */
  public getData(): Float32Array {
    return this.data;
  }

  // Basic Rendering API
  public setMesh(mesh: Mesh): void {
    this.mesh = mesh;
  }
  public getMesh(): Mesh | null {
    return this.mesh;
  }
}

/** The terrain world in which the game takes place. */
export class World {
  /** The size of each chunk in the world. */
  public chunkSize: number;
  /** The number of chunks to render in each direction from the player. */
  public renderDistance: number;
  /** The height of the world in points. */
  private terrainHeight: number;
  /** The noise generator used to create the world's terrain. */
  private noiseGenerator: NoiseFunction3D;

  /** The current position of the player. */
  private playerPosition: Vector3;
  /** The chunk containing the player, used to detect chunk-boundary crossings. */
  private playerChunkPosition: Vector3;
  /** Indicates if the world has been modified and needs to be updated. */
  private worldDirty: boolean = false;
  /** The chunks surrounding the player. */
  private surroundingChunks: Map<
    ChunkKey,
    { chunkCoords: Vector3; chunk: Chunk }
  > = new Map();
  // TODO: Add an edit map

  /**
   * Constructs a branch new world.
   *
   * @param chunkSize The size of each chunk in the world.
   * @param terrainHeight The height of the terrain in points.
   * @param renderDistance The number of chunks to render in each direction from the player.
   */
  constructor(
    chunkSize: number,
    terrainHeight: number,
    renderDistance: number,
  ) {
    this.chunkSize = chunkSize;
    this.terrainHeight = terrainHeight;
    this.renderDistance = renderDistance;

    // Create our noise generator for terrain generation.
    this.noiseGenerator = createNoise3D(); // We use a basic simplex 3d noise generator for terrain generation.

    this.playerPosition = new Vector3(0, 0, 0);
    this.playerChunkPosition = new Vector3(0, 0, 0);
    this.worldDirty = true;
  }

  // Chunk API - Internal
  public static getWorldPositionFromChunkPosition(
    vec: Vector3,
    chunkSize: number,
  ): Vector3 {
    return new Vector3(vec.x * chunkSize, vec.y * chunkSize, vec.z * chunkSize);
  }
  public static getChunkPositionFromWorldPosition(
    vec: Vector3,
    chunkSize: number,
  ): Vector3 {
    const chunkX = Math.floor(vec.x / chunkSize);
    const chunkY = Math.floor(vec.y / chunkSize);
    const chunkZ = Math.floor(vec.z / chunkSize);
    return new Vector3(chunkX, chunkY, chunkZ);
  }
  private generateChunk(vec: Vector3): Chunk {
    const chunk = new Chunk(this.chunkSize);
    // TODO: If we are above the terrain height, we can skip generating the chunk and return an empty chunk.
    chunk.generateInitialTerrain(this.noiseGenerator, vec, this.terrainHeight);
    return chunk;
  }
  private generateChunksAroundPlayer(): void {
    // Compute the chunk coordinates of the player based on their position and the chunk size.
    const {
      x: playerChunkX,
      y: playerChunkY,
      z: playerChunkZ,
    } = World.getChunkPositionFromWorldPosition(
      this.playerPosition,
      this.chunkSize,
    );
    // Generate chunks in a circle around the player
    const radius = this.renderDistance;
    const radiusSquared = radius * radius;
    const desired = new Set<ChunkKey>();
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          // Skip chunks that are outside the spherical radius from the player.
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;

          // Compute the chunk coordinates for the current offset and generate the chunk if it doesn't already exist.
          const chunkX = playerChunkX + dx;
          const chunkY = playerChunkY + dy;
          const chunkZ = playerChunkZ + dz;
          const chunkCoords = new Vector3(chunkX, chunkY, chunkZ);
          const key = convertVectorToKey(chunkCoords);

          // Add the chunk to the desired set and generate it if it doesn't already exist in the surroundingChunks map.
          desired.add(key);
          if (!this.surroundingChunks.has(key)) {
            this.surroundingChunks.set(key, {
              chunkCoords: chunkCoords,
              chunk: this.generateChunk(
                World.getWorldPositionFromChunkPosition(
                  chunkCoords,
                  this.chunkSize,
                ),
              ),
            });
          }
        }
      }
    }

    // Remove chunks that are no longer within the desired radius.
    for (const key of this.surroundingChunks.keys()) {
      if (!desired.has(key)) {
        // TODO: Consider adding a chunk unloading mechanism here that saves the changes to the chunk to disk or to a server before removing it from memory.
        this.surroundingChunks.delete(key);
      }
    }

    this.worldDirty = false;
  }

  // TODO: Edit API - Public

  // Player API - Public
  public setPlayerPosition(vec: Vector3): void {
    this.playerPosition.copy(vec);
    const chunkX = Math.floor(vec.x / this.chunkSize);
    const chunkY = Math.floor(vec.y / this.chunkSize);
    const chunkZ = Math.floor(vec.z / this.chunkSize);
    if (
      chunkX === this.playerChunkPosition.x &&
      chunkY === this.playerChunkPosition.y &&
      chunkZ === this.playerChunkPosition.z
    ) {
      return;
    }

    this.playerChunkPosition.set(chunkX, chunkY, chunkZ);
    this.worldDirty = true;
  }

  // Update cycle - Public
  public update(): void {
    // If the world is dirty, then we must regenerate the chunks around the player.
    if (this.worldDirty) this.generateChunksAroundPlayer();
  }

  // Render API - Public
  public getRenderChunks(material: Material): Mesh[] {
    // Compute the player's position in chunk coordinates
    const {
      x: playerChunkX,
      y: playerChunkY,
      z: playerChunkZ,
    } = World.getChunkPositionFromWorldPosition(
      this.playerPosition,
      this.chunkSize,
    );
    // Get the chunks to render from the surroundingChunks map and sort them by distance from the player.
    const chunksToRender = Array.from(this.surroundingChunks.values());
    // Compute the distance from the player to each chunk and sort them in ascending order.
    const chunksToRenderWithDistance = chunksToRender.map(
      ({ chunkCoords, chunk }) => {
        // Compute it here so we don't have to compute it multiple times during the sort.
        const distSquared =
          (chunkCoords.x - playerChunkX) ** 2 +
          (chunkCoords.y - playerChunkY) ** 2 +
          (chunkCoords.z - playerChunkZ) ** 2;
        return { chunkCoords, chunk, distSquared };
      },
    );
    // Sort the chunks by distance from the player, so that we can render the closest chunks first.
    chunksToRenderWithDistance.sort((a, b) => a.distSquared - b.distSquared);
    // Create game objects for each chunk and return them.
    const meshes: Mesh[] = [];
    for (const { chunkCoords, chunk } of chunksToRenderWithDistance) {
      // If the chunk doesn't have a mesh, then we need to generate it.
      const chunkMesh = chunk.getMesh();
      if (chunkMesh !== null) {
        meshes.push(chunkMesh);
        continue;
      }

      // Process the chunk geometry with marching cubes
      const positions = MarchingCubes.getChunkGeometry(chunk);
      // Create a new three mesh for the chunk
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(positions, 3),
      );
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(
        chunkCoords.x * this.chunkSize,
        chunkCoords.y * this.chunkSize,
        chunkCoords.z * this.chunkSize,
      );
      chunk.setMesh(mesh);
      meshes.push(mesh);
    }

    return meshes;
  }
}
