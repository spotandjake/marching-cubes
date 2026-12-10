import * as THREE from "three";
import { Vector3, Material } from "three";
import { type NoiseFunction3D, createNoise3D } from "simplex-noise";
import Chunk from "./chunk.ts";

// TODO: Documentation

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
  /** The material to use for the chunks in the world. */
  private worldMaterial: Material;
  /** The chunk containing the player, used to detect chunk-boundary crossings. */
  private playerChunkPosition: Vector3;
  /** Indicates if the world has been modified and needs to be updated. */
  private worldDirty: boolean = false;
  /** The chunks surrounding the player. */
  private surroundingChunks: Map<ChunkKey, Chunk> = new Map();
  // TODO: Add an edit map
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
   * @param worldMaterial The material to use for the chunks in the world.
   */
  constructor(
    chunkSize: number,
    terrainHeight: number,
    worldMaterial: Material,
  ) {
    super();
    this.chunkSize = chunkSize;
    this.terrainHeight = terrainHeight;
    this.worldMaterial = worldMaterial;

    // Create our noise generator for terrain generation.
    this.noiseGenerator = createNoise3D(); // We use a basic simplex 3d noise generator for terrain generation.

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

  // TODO: Edit API - Public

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
