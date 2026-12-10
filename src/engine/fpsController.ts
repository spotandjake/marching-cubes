import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

/** A controller for managing first-person camera movement. */
export default class FirstPersonController {
  /** The DOM element that the controller is attached to. */
  private domElement: HTMLElement;
  /** The speed at which the player moves. */
  private speed: number;
  /** The camera that the controller is managing. */
  private camera: THREE.Camera;
  /** The underlying three.js pointer lock controls. */
  private controls: PointerLockControls;
  /** The set of currently pressed keys. */
  private keys = new Set<string>();
  /** The direction of relative movement. */
  private direction = new THREE.Vector3();

  constructor(
    camera: THREE.Camera,
    domElement: HTMLElement,
    speed: number = 5,
  ) {
    this.domElement = domElement;
    this.speed = speed;
    this.camera = camera;
    this.controls = new PointerLockControls(camera, domElement);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);

    domElement.addEventListener("click", this.onClick);
  }
  // Internal hook functions
  private onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
  };
  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };
  private onBlur = (): void => {
    this.keys.clear();
  };
  private onClick = (): void => {
    this.controls.lock();
  };

  // Public api
  /** The main update function, used to process input and update the player's position. */
  public update(delta: number): void {
    if (!this.isLocked) return;
    // Compute a relative movement vector based on the keys pressed/
    this.direction.set(
      Number(this.keys.has("KeyD")) - Number(this.keys.has("KeyA")),
      Number(this.keys.has("Space")) - Number(this.keys.has("ShiftLeft")),
      Number(this.keys.has("KeyW")) - Number(this.keys.has("KeyS")),
    );
    // If the direction vector is zero, then we don't need to move the player, so we can return early.
    if (this.direction.lengthSq() === 0) return;
    // Normalize and apply the movement vector to the camera's position, scaled by the speed and delta time.
    this.direction.normalize();
    this.controls.moveForward(this.direction.z * this.speed * delta);
    this.controls.moveRight(this.direction.x * this.speed * delta);
    this.camera.position.y += this.direction.y * this.speed * delta;
  }

  /** Returns true if the player is currently locked in first-person mode. */
  public get isLocked(): boolean {
    return this.controls.isLocked;
  }
  /** Forces the player to lock into first-person mode. */
  public lock(): void {
    this.controls.lock();
  }
  /** Forces the player to unlock from first-person mode. */
  public unlock(): void {
    this.controls.unlock();
  }

  /** Disposes of the controller and cleans up event listeners. */
  public dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);

    this.domElement.removeEventListener("click", this.onClick);
    this.controls.dispose();

    this.keys.clear();
  }
}
