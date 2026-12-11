// Shared player definitions, split out so states and Player don't import each other.

import type { Size } from './physics';

export enum State {
  Normal,
  Air,
  Jump,
  Roll,
  SpinDash,
}

export enum Input {
  X,
  Y,
  Action,
  Action2,
  Action3,
}

export interface PlayerState {
  enter?(): void;
  exit?(): void;
  /** _process(): input-driven transitions. */
  process(delta: number): void;
  /** _physics_process(): speed changes. */
  physics(delta: number): void;
}

/** Hitbox sizes (HITBOXESSONIC in Player.gd; full width/height). */
export const HITBOX = {
  NORMAL: { w: 18, h: 38 },
  ROLL: { w: 14, h: 28 },
  CROUCH: { w: 18, h: 22 },
} satisfies Record<string, Size>;

/** Animation names used by the renderer. */
export type Pose = 'idle' | 'walk' | 'run' | 'dash' | 'skid' | 'push' | 'crouch' | 'lookUp' | 'roll' | 'spinDash' | 'air';
