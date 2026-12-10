import type { NoiseFunction3D } from 'simplex-noise';
import { createNoise3D } from 'simplex-noise';

const convertVectorToKey = (x: number, y: number, z: number): bigint => {
  // We need a unique key for each chunk, but vectors are a reference type, so we can't use them directly as keys in a Map. Instead, we can pack the vector to a unique bigint key.
  return (BigInt(x) << 32n) |
         (BigInt(y) << 16n) |
          BigInt(z);
}

// TODO: Find a good home for this
const terrain = (
  noise3D: NoiseFunction3D,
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

class Chunk {
  /** The size of each dimension of the chunk. */
  private size: number;
  /** The volumetric point cloud data for the chunk. */
  private data: Float32Array;

  constructor(size: number) {
    this.size = size;
    // Each point in the chunk is represented by a single float value, so the total number of points is `size * size * size`.
    this.data = new Float32Array(size * size * size);
  }

  /** Generates the initial terrain for the chunk. */
  public generateInitialTerrain(generator: NoiseFunction3D, x: number, y: number, z: number): void {
    // Walkthrough the world
    for (let localX = 0; localX < this.size; localX++) {
      for (let localY = 0; localY < this.size; localY++) {
        for (let localZ = 0; localZ < this.size; localZ++) {
          const worldX = x + localX;
          const worldY = y + localY;
          const worldZ = z + localZ;
          // Sample the terrain function to determine the density at this point in the chunk.
          const density = terrain(generator, worldX, worldY, worldZ, this.size);
          this.data[localX * this.size * this.size + localY * this.size + localZ] = density;
        }
      }
    }
  }
}

class World {
  /** The size of each chunk in the world. */
  public chunkSize: number;
  /** The number of chunks to render in each direction from the player. */
  public renderDistance: number;
  /** The height of the world in points. */
  private terrainHeight: number;
  /** The noise generator used to create the world's terrain. */
  private noiseGenerator: NoiseFunction3D;

  /** The current position of the player. */
  private playerPosition: { x: number, y: number, z: number };
  /** Indicates if the world has been modified and needs to be updated. */
  private worldDirty: boolean = false;
  /** The chunks surrounding the player. */
  private surroundingChunks: Map<{ x: number, y: number, z: number }, Chunk> = new Map();
  // TODO: Add an edit map

  constructor(chunkSize: number, terrainHeight: number, renderDistance: number) {    
    this.chunkSize = chunkSize;
    this.terrainHeight = terrainHeight;
    this.renderDistance = renderDistance;

    // Create our noise generator for terrain generation.
    this.noiseGenerator = createNoise3D(); // We use a basic simplex 3d noise generator for terrain generation.

    this.playerPosition = { x: 0, y: 0, z: 0 };
    this.worldDirty = true;
  }

  // Chunk API - Internal
  private generateChunk(x: number, y: number, z: number): Chunk {
    const chunk = new Chunk(this.chunkSize);
    // TODO: If we are above the terrain height, we can skip generating the chunk and return an empty chunk.
    chunk.generateInitialTerrain(this.noiseGenerator, x, y, z);
    return chunk;
  }
  private generateChunksAroundPlayer(): void {
    // Compute the chunk coordinates of the player based on their position and the chunk size.
    // TODO: This should probably just be a function
    const playerChunkX = Math.floor(this.playerPosition.x / this.chunkSize);
    const playerChunkY = Math.floor(this.playerPosition.y / this.chunkSize);
    const playerChunkZ = Math.floor(this.playerPosition.z / this.chunkSize);

    // Generate chunks in a circle around the player
    const radius = this.renderDistance;
    const radiusSquared = radius * radius;
    const desired = new Set<string>();
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          // Skip chunks that are outside the spherical radius from the player.
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;

          // Compute the chunk coordinates for the current offset and generate the chunk if it doesn't already exist.
          const chunkX = playerChunkX + dx;
          const chunkY = playerChunkY + dy;
          const chunkZ = playerChunkZ + dz;
          const key = { x: chunkX, y: chunkY, z: chunkZ };

          desired.add(key);
          if (!this.surroundingChunks.has(key)) {
            this.surroundingChunks.set(
              key,
              this.generateChunk(
                chunkX * this.chunkSize,
                chunkY * this.chunkSize,
                chunkZ * this.chunkSize,
              ),
            );
          }
        }
      }
    }
  } 

  // TODO: Edit API - Public

  // Player API - Public
  public setPlayerPosition(x: number, y: number, z: number): void {
    this.playerPosition = { x, y, z };
    this.worldDirty = true;
  }

  // Update cycle - Public
  public update(): void {
    if (this.worldDirty) this.generateChunksAroundPlayer();
  }

  // TODO: Some sort of function to get the chunk at a given world position
}