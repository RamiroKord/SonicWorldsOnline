// Port of the core of Scripts/Player/Player.gd: constants, input encoding,
// state switching, movement actions and landing. Character abilities,
// shields, water, super forms, partner AI and gimmicks are not ported yet.

import { DEG, angleDeg, clamp, divByDelta, moveToward, sign } from './math';
import { PhysicsObject, type Size } from './physics';
import { HITBOX, Input, State, type PlayerState, type Pose } from './playerDefs';
import type { InputFrame } from './input';
import type { Terrain } from './terrain';
export { HITBOX, Input, State, type PlayerState, type Pose } from './playerDefs';
import { AirState } from './states/air';
import { NormalState } from './states/normal';
import { RollState } from './states/roll';
import { SpinDashState } from './states/spindash';

export class Player extends PhysicsObject {
  // Speed constants (px/s where scaled by 60, per-frame otherwise).
  acc = 0.046875;
  dec = 0.5;
  frc = 0.046875;
  rollfrc = this.frc * 0.5;
  rolldec = 0.125;
  top = 6 * 60;
  toproll = 16 * 60;
  slp = 0.125;
  slprollup = 0.078125;
  slprolldown = 0.3125;
  fall = 2.5 * 60;
  air = 0.09375;
  jmp = 6.5 * 60;
  grv = 0.21875;
  releaseJmp = 4;

  spindashPower = 0;
  abilityUsed = false;
  horizontalLockTimer = 0;
  airControl = true;
  direction = 1;
  groundSpeed = 0;
  pushingWall = 0;
  spriteRotation = 90;
  pose: Pose = 'air';

  // Camera hints read by Camera.
  camLockTime = 0;
  camLookAmount = 0;
  camLookOff = 0;

  /** XInput/YInput are -1/0/1; buttons are 0 none, 1 pressed, 2 held. */
  inputs = [0, 0, 0, 0, 0];

  state: State = State.Air;
  readonly states: Record<State, PlayerState>;

  limits = { left: 0, right: Infinity, top: 0, bottom: Infinity };
  spawn = { x: 0, y: 0 };
  deaths = 0;

  constructor(readonly terrain: Terrain) {
    super();
    this.size = { ...HITBOX.NORMAL };
    this.states = {
      [State.Normal]: new NormalState(this),
      [State.Air]: new AirState(this, false),
      [State.Jump]: new AirState(this, true),
      [State.Roll]: new RollState(this),
      [State.SpinDash]: new SpinDashState(this),
    };
  }

  // ---- per-tick update ----

  update(frame: InputFrame, delta: number): void {
    this.setInputs(frame);
    this.states[this.state].process(delta);

    this.step(this.terrain, delta);
    this.afterPhysics();
    this.states[this.state].physics(delta);

    this.updateTimers(delta);
  }

  private setInputs(f: InputFrame): void {
    const btn = (held: boolean, prev: number) => (held ? (prev > 0 ? 2 : 1) : 0);
    this.inputs[Input.X] = (f.right ? 1 : 0) - (f.left ? 1 : 0);
    this.inputs[Input.Y] = (f.down ? 1 : 0) - (f.up ? 1 : 0);
    this.inputs[Input.Action] = btn(f.action, this.inputs[Input.Action]);
    this.inputs[Input.Action2] = btn(f.action2, this.inputs[Input.Action2]);
    this.inputs[Input.Action3] = btn(f.action3, this.inputs[Input.Action3]);
  }

  anyActionPressed(): boolean {
    return this.inputs[Input.Action] === 1 || this.inputs[Input.Action2] === 1 || this.inputs[Input.Action3] === 1;
  }

  anyActionHeldOrPressed(): boolean {
    return this.inputs[Input.Action] > 0 || this.inputs[Input.Action2] > 0 || this.inputs[Input.Action3] > 0;
  }

  /** Wall pushing, level bounds and death (from Player._physics_process). */
  private afterPhysics(): void {
    if (this.ground) this.groundSpeed = this.movement.x;

    if (this.wallContact !== 0) {
      this.pushingWall = this.wallContact * 2;
      if (this.inputs[Input.X] !== sign(this.pushingWall)) this.pushingWall = 0;
    } else if (this.pushingWall !== 0) {
      this.pushingWall -= sign(this.pushingWall);
    }

    const margin = 16;
    if (this.x < this.limits.left + margin || this.x > this.limits.right - margin) this.movement.x = 0;
    this.x = clamp(this.x, this.limits.left + margin, this.limits.right - margin);

    if (this.y > this.limits.bottom) this.kill();
  }

  private updateTimers(delta: number): void {
    if (this.horizontalLockTimer > 0 && this.ground) this.horizontalLockTimer -= delta;
    if (this.camLockTime > 0) this.camLockTime -= delta;

    // Camera look offset (camLookDist [-104, 88], formula kept from Player.gd).
    this.camLookAmount = clamp(this.camLookAmount, -1, 1);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    this.camLookOff = lerp(0, -104, Math.min(0, -this.camLookAmount)) + lerp(0, 88, Math.min(0, this.camLookAmount));
    if (this.camLookAmount !== 0) {
      const back = delta * 2;
      this.camLookAmount = Math.abs(this.camLookAmount) > back ? this.camLookAmount - sign(this.camLookAmount) * back : 0;
    }

    // Sprite rotation eases back upright in the air.
    if (this.ground) {
      this.spriteRotation = this.angle / DEG + 90;
    } else if (this.spriteRotation + 90 >= 180) {
      this.spriteRotation = Math.max(90, this.spriteRotation - 168.75 * delta);
    } else {
      this.spriteRotation = Math.min(360, this.spriteRotation + 168.75 * delta);
    }
  }

  // ---- state machine ----

  setState(next: State, forceSize?: Size): void {
    if (this.state !== next) {
      const prev = this.state;
      this.state = next;
      this.states[prev].exit?.();
      this.states[next].enter?.();
    }
    if (forceSize) this.setSize(forceSize);
    else if (next === State.Jump || next === State.Roll) this.setSize(HITBOX.ROLL);
    else this.setSize(HITBOX.NORMAL);
  }

  // ---- actions ----

  /** action_move(): ground acceleration, turning and friction. */
  actionMove(delta: number): void {
    const x = this.inputs[Input.X];
    const k = divByDelta(delta);
    if (x !== 0) {
      if (this.horizontalLockTimer <= 0 && this.movement.x * x < this.top) {
        if (sign(this.movement.x) === x || sign(this.movement.x) === 0) {
          if (Math.abs(this.movement.x) < this.top) {
            this.movement.x = moveToward(this.movement.x, this.top * x, this.acc / k);
          }
        } else {
          this.movement.x += (this.dec / k) * x;
          // Turning quirk: crossing zero while braking leaves 0.5 px/frame.
          if (sign(this.movement.x) !== sign(this.movement.x - (this.dec / k) * x)) {
            this.movement.x = 0.5 * 60 * sign(this.movement.x);
          }
        }
      }
    } else if (this.movement.x !== 0) {
      const f = (this.frc / k) * sign(this.movement.x);
      this.movement.x = sign(this.movement.x - f) === sign(this.movement.x) ? this.movement.x - f : 0;
    }
  }

  /** action_jump(): jump perpendicular to the current surface. */
  actionJump(airJumpControl = true): void {
    this.movement.y = -this.jmp;
    this.airControl = airJumpControl;
    this.disconnectFromFloor();
    this.setState(State.Jump);
    this.pose = 'roll';
  }

  /** land_floor(): convert air speed to ground speed on steep landings. */
  protected override onLand(): void {
    this.abilityUsed = false;
    const a = angleDeg(this.angle);
    if (a >= 22.5 && a <= 337.5 && Math.abs(this.movement.x) < this.movement.y) {
      const s = sign(Math.sin(this.angle));
      this.movement.x = a < 45 || a > 315 ? this.movement.y * 0.5 * s : this.movement.y * s;
    }
    this.movement.y = 0;
  }

  kill(): void {
    this.deaths++;
    this.respawn();
  }

  respawn(): void {
    this.x = this.spawn.x;
    this.y = this.spawn.y;
    this.movement = { x: 0, y: 0 };
    this.angle = 0;
    this.ground = false;
    this.horizontalLockTimer = 0;
    this.spriteRotation = 90;
    this.size = { ...HITBOX.NORMAL };
    this.setState(State.Air);
  }
}
