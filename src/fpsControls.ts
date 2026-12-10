
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

export class FirstPersonControls {
  private domElement: HTMLElement;
  private speed: number;
  private camera: THREE.Camera;
  private controls: PointerLockControls;
  private keys = new Set<string>();
  private direction = new THREE.Vector3();

  constructor(
    camera: THREE.Camera,
    domElement: HTMLElement,
    speed: number = 5
  ) {
    this.domElement = domElement;
    this.speed = speed;
    this.camera = camera;
    this.controls = new PointerLockControls(camera, domElement);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    domElement.addEventListener('click', this.onClick);
  }

  get isLocked(): boolean {
    return this.controls.isLocked;
  }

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

  update(delta: number): void {
    if (!this.isLocked) return;

    this.direction.set(
      Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')),
      Number(this.keys.has('Space')) - Number(this.keys.has('ShiftLeft')),
      Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'))
    );

    if (this.direction.lengthSq() === 0) return;

    this.direction.normalize();

    this.controls.moveForward(
      this.direction.z * this.speed * delta
    );

    this.controls.moveRight(
      this.direction.x * this.speed * delta
    );
    this.camera.position.y += this.direction.y * this.speed * delta;
  }

  lock(): void {
    this.controls.lock();
  }

  unlock(): void {
    this.controls.unlock();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);

    this.domElement.removeEventListener('click', this.onClick);
    this.controls.dispose();

    this.keys.clear();
  }
}