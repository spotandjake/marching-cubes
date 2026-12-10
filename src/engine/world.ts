import * as THREE from "three";
import { Vector3 } from "three";
import { type NoiseFunction3D, createNoise3D } from "simplex-noise";
import Chunk from "./chunk.ts";

import worldVertexShader from "./shaders/world.vert?raw";
import worldFragmentShader from "./shaders/world.frag?raw";

// We use a custom shader material for the world to allow more control over the rendering of the terrain, including the ability to apply different colors based on height and to apply fog effects.
const worldMaterial = (terrainHeight: number) =>
  new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        soilColor: { value: new THREE.Color("#654321") },
        grassColor: { value: new THREE.Color("#4f8a3c") },
        rockColor: { value: new THREE.Color("#77766b") },
        peakColor: { value: new THREE.Color("#858585") },
        terrainHeight: { value: terrainHeight },
      },
    ]),
    fog: true,
    vertexShader: worldVertexShader,
    fragmentShader: worldFragmentShader,
  });

/** An internal key for a chunk in the world. */
type ChunkKey = string;
/** Computes a stable key for a chunk's integer coordinates. */
const convertVectorToKey = (vec: Vector3): ChunkKey =>
  `${vec.x},${vec.y},${vec.z}`;

/** The terrain world in which the game takes place. */
export default class World extends THREE.Object3D {
  /** The size of each chunk in the world. */
  private chunkSize: number;
  /** The number of chunks to render in each direction from the player. */
  private renderDistance: number = 5;
  /** The height of the world in points. */
  private terrainHeight: number;
  /** The noise generator used to create the world's terrain. */
  private noiseGenerator: NoiseFunction3D;
  /** The chunk containing the player, used to detect chunk-boundary crossings. */
  private playerChunkPosition: Vector3;
  /** Indicates if the world has been modified and needs to be updated. */
  private worldDirty: boolean = false;
  /** The material used to render the world's terrain. */
  private worldMaterial: THREE.ShaderMaterial;
  /** The chunks surrounding the player. */
  private surroundingChunks: Map<ChunkKey, Chunk> = new Map();
  /**
   * Edit map for the world. 
   * 
   * NOTE: This is insanely inefficient and it would be best if it were replaced with a more efficient data structure.
   */
  private editMap: Map<ChunkKey, { x: number; y: number; z: number, density: number }[]> = new Map();
  /** Debug: Weather to render chunk boundaries. */
  private DebugRenderChunkBoundaries: boolean = false;
  /** Debug: Whether to render the point cloud. */
  private DebugRenderPointCloud: boolean = false;
  /** Debug: The isolevel for the marching cubes algorithm. */
  private DebugIsolevel: number = 0;

  /**
   * Constructs a branch new world.
   *
   * @param chunkSize The size of each chunk in the world.
   * @param terrainHeight The height of the terrain in points.
   */
  constructor(chunkSize: number, terrainHeight: number) {
    super();
    this.chunkSize = chunkSize;
    this.terrainHeight = terrainHeight;

    // Create our noise generator for terrain generation.
    this.noiseGenerator = createNoise3D(); // We use a basic simplex 3d noise generator for terrain generation.
    this.worldMaterial = worldMaterial(terrainHeight);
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
  private generateChunksAroundPlayer(): void {
    // Convert the player's world position to chunk coordinates.
    const {
      x: playerChunkX,
      y: playerChunkY,
      z: playerChunkZ,
    } = this.playerChunkPosition;

    // Generate chunks around the player in a circular pattern based on the render distance.
    const radius = this.renderDistance;
    const radiusSquared = radius * radius;
    const desired = new Set<ChunkKey>();
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          // If the chunk is outside the circular radius, skip it.
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;

          // Compute the chunk coordinates for the current offset
          const chunkX = playerChunkX + dx;
          const chunkY = playerChunkY + dy;
          const chunkZ = playerChunkZ + dz;
          const chunkCoords = new Vector3(chunkX, chunkY, chunkZ);
          const key = convertVectorToKey(chunkCoords);

          // Add the chunk to the set of desired chunks
          desired.add(key);

          // If the chunk exists in the chunk map then we can skip it
          if (this.surroundingChunks.has(key)) continue;

          // If the chunk is not already in the surroundingChunks map, generate it and add it to the map
          const chunkWorldCoords = World.getWorldPositionFromChunkPosition(
            chunkCoords,
            this.chunkSize,
          );
          const chunk = new Chunk(
            chunkWorldCoords,
            this.chunkSize,
            this.DebugIsolevel,
            this.worldMaterial,
          );
          // Generate the initial terrain for the chunk
          chunk.generateInitialTerrain(this.noiseGenerator, this.terrainHeight);
          // Apply any edits that have been made to the chunk
          const edits = this.editMap.get(key);
          if (edits) {
            for (const edit of edits) {
              chunk.editDensity(edit.x, edit.y, edit.z, edit.density);
            }
          }
          // Add the chunk to the surroundingChunks map and add to the world
          this.surroundingChunks.set(key, chunk);
          this.add(chunk);
        }
      }
    }

    // Remove chunks that are no longer within the desired radius.
    for (const [key, chunk] of this.surroundingChunks.entries()) {
      if (!desired.has(key)) {
        // Remove the chunk because it is no longer within the desired radius.
        this.surroundingChunks.delete(key);
        chunk.dispose();
        this.remove(chunk);
      } else {
        // Update the debug information for the chunk if it is still within the desired radius.
        chunk.shouldDebugRenderChunkBoundaries(this.DebugRenderChunkBoundaries);
        chunk.shouldDebugRenderPointCloud(this.DebugRenderPointCloud);
        chunk.setDebugIsolevel(this.DebugIsolevel);
      }
    }

    // The world is no longer dirty because we have generated all the chunks around the player.
    this.worldDirty = false;
  }

  // Debug API - Public
  public shouldDebugRenderChunkBoundaries(shouldRender: boolean): void {
    // If the debug render state is the same as the current state, then we don't need to do anything.
    if (shouldRender === this.DebugRenderChunkBoundaries) return;

    // The world is dirty because chunks need to be re-rendered with or without the chunk boundaries.
    this.worldDirty = true;
    // Update the debug state
    this.DebugRenderChunkBoundaries = shouldRender;
  }
  public shouldDebugRenderPointCloud(shouldRender: boolean): void {
    // If the debug render state is the same as the current state, then we don't need to do anything.
    if (shouldRender === this.DebugRenderPointCloud) return;

    // The world is dirty because chunks need to be re-rendered with or without the point cloud.
    this.worldDirty = true;
    // Update the debug state
    this.DebugRenderPointCloud = shouldRender;
  }
  public setDebugRenderDistance(distance: number): void {
    // If the debug render distance is the same as the current distance, then we don't need to do anything.
    if (distance === this.renderDistance) return;

    // The world is dirty because chunks need to be re-rendered with the new render distance.
    this.worldDirty = true;
    // Update the debug render distance
    this.renderDistance = distance;
  }
  public setDebugIsolevel(isolevel: number): void {
    // If the debug isolevel is the same as the current isolevel, then we don't need to do anything.
    if (isolevel === this.DebugIsolevel) return;

    // The world is dirty because chunks need to be re-rendered with the new isolevel.
    this.worldDirty = true;
    // Update the debug isolevel
    this.DebugIsolevel = isolevel;
  }

  // Edit API - Public
  /**
   * Edits the world by adding or removing geometry around the specified position.
   *
   * @param position The world position to edit.
   * @param add `true` if we are adding material, `false` if we are removing material.
   * @param radius The radius around the position to edit.
   */
  public editWorld(position: Vector3, add: boolean, radius: number): void {
    /*
     * This function is a lot messier then I would like however editing the world is a very complex operation.
     *
     * In theory making an edit is as simple as casting a ray, determining the center of the edit operation and then
     * iterating over all the points within the edit radius and modifying the density.
     * 
     * However because the world is broken into chunks it means that these edits can take place across multiple chunks and we need to determine which chunk contains the point we are editing and then convert the world coordinates to local chunk coordinates.
     */
    // Determine the center of the edit operation and the bounds of the edit area.
    const center = new Vector3(
      Math.round(position.x),
      Math.round(position.y),
      Math.round(position.z),
    );
    const radiusSquared = radius * radius;
    const min = new Vector3(
      Math.floor(center.x - radius),
      Math.floor(center.y - radius),
      Math.floor(center.z - radius),
    );
    const max = new Vector3(
      Math.ceil(center.x + radius),
      Math.ceil(center.y + radius),
      Math.ceil(center.z + radius),
    );

    // Iterate over all points within the edit boundary.
    for (let worldX = min.x; worldX <= max.x; worldX++) {
      for (let worldY = min.y; worldY <= max.y; worldY++) {
        for (let worldZ = min.z; worldZ <= max.z; worldZ++) {
          const dx = worldX - center.x;
          const dy = worldY - center.y;
          const dz = worldZ - center.z;
          // Skip points that are outside the edit radius.
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;

          // Determine which chunks contain the current point and edit the density of those chunks
          const containingChunks: Array<{
            key: ChunkKey;
            chunk: Chunk;
            localX: number;
            localY: number;
            localZ: number;
          }> = [];
          const firstChunkX = Math.floor(worldX / this.chunkSize);
          const firstChunkY = Math.floor(worldY / this.chunkSize);
          const firstChunkZ = Math.floor(worldZ / this.chunkSize);
          for (let chunkX = firstChunkX - 1; chunkX <= firstChunkX; chunkX++) {
            for (
              let chunkY = firstChunkY - 1;
              chunkY <= firstChunkY;
              chunkY++
            ) {
              for (
                let chunkZ = firstChunkZ - 1;
                chunkZ <= firstChunkZ;
                chunkZ++
              ) {
                const key = `${chunkX},${chunkY},${chunkZ}`;
                const chunk = this.surroundingChunks.get(key);
                if (!chunk) continue;
                const localX = worldX - chunk.position.x;
                const localY = worldY - chunk.position.y;
                const localZ = worldZ - chunk.position.z;
                if (
                  localX >= 0 &&
                  localX <= this.chunkSize &&
                  localY >= 0 &&
                  localY <= this.chunkSize &&
                  localZ >= 0 &&
                  localZ <= this.chunkSize
                ) {
                  containingChunks.push({ key, chunk, localX, localY, localZ });
                }
              }
            }
          }
          // If no chunks contain the current point, then we don't need to do anything.
          if (containingChunks.length === 0) continue;
          // If we have chunks that contain the current point, then we need to edit the density of those chunks. We will use the first chunk's density as the base density and add or subtract from it based on whether we are adding or removing material.
          const first = containingChunks[0];
          const densityChange = add ? 1 : -1;
          const editedDensity =
            first.chunk.getDensity(first.localX, first.localY, first.localZ) +
            densityChange;
          for (const entry of containingChunks) {
            entry.chunk.editDensity(
              entry.localX,
              entry.localY,
              entry.localZ,
              editedDensity,
            );
            // TODO: This is awful
            this.editMap.set(entry.key, [
              ...(this.editMap.get(entry.key) ?? []),
              {
                x: entry.localX,
                y: entry.localY,
                z: entry.localZ,
                density: editedDensity,
              },
            ]);
          }
        }
      }
    }

    this.worldDirty = true;
  }

  // Update cycle - Public
  /** Updates the world based on the player's position. */
  public update(player: THREE.Object3D): void {
    // If the player has moved to a new chunk, mark the world as dirty so we can regenerate the chunks around the player.
    const playerChunkPosition = World.getChunkPositionFromWorldPosition(
      player.position,
      this.chunkSize,
    );
    if (!playerChunkPosition.equals(this.playerChunkPosition)) {
      this.playerChunkPosition.copy(playerChunkPosition);
      this.worldDirty = true;
    }

    // If the world is dirty, regenerate the chunks around the player.
    if (this.worldDirty) this.generateChunksAroundPlayer();

    // Update the chunks around the player.
    for (const chunk of this.surroundingChunks.values()) chunk.update();
  }
}
