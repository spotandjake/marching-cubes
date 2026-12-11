// This module set's up a basic debug ui using lil-gui. It is not required for the application to run, but it is useful for debugging and testing.
import { GUI } from "three/addons/libs/lil-gui.module.min.js";

/** This class sets up a basic debug ui using lil-gui, which is included with three.js. */
export default class DebugMenu extends GUI {
  /** The current state of the debug menu. */
  private state = {
    // Toggles
    chunkBoundaries: false,
    pointCloud: false,
    // Sliders
    renderDistance: 6,
    isolevel: 0,
    // Editing
    hitSphere: false,
    editRadius: 1,
    editStrength: 1,
  };

  /** Construct a new instance of the debug menu. */
  constructor() {
    super();
    // Toggles
    this.add(this.state, "chunkBoundaries");
    this.add(this.state, "pointCloud");
    // Sliders
    this.add(this.state, "renderDistance", 1, 15, 1);
    this.add(this.state, "isolevel");
    // Editing
    this.add(this.state, "hitSphere");
    this.add(this.state, "editRadius", 1, 5, 0.1);
    this.add(this.state, "editStrength", 0.1, 10, 0.1);
  }

  /** Whether the chunk boundaries are enabled. */
  public getChunkBoundariesEnabled(): boolean {
    return this.state.chunkBoundaries;
  }

  /** Whether the point cloud is enabled. */
  public getPointCloudEnabled(): boolean {
    return this.state.pointCloud;
  }

  /** The render distance. */
  public getRenderDistance(): number {
    return this.state.renderDistance;
  }

  /** The isolevel. */
  public getIsolevel(): number {
    return this.state.isolevel;
  }

  /** Whether the hit sphere is enabled. */
  public getHitSphereEnabled(): boolean {
    return this.state.hitSphere;
  }

  /** The edit radius. */
  public getEditRadius(): number {
    return this.state.editRadius;
  }

  /** The edit strength. */
  public getEditStrength(): number {
    return this.state.editStrength;
  }
}
