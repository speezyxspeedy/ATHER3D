import { clamp, lerp } from '@aether3d/math';
import type { TorquePoint, VehicleSpec } from './VehicleCatalog.js';

export type RoadSurfaceType =
  | 'asphalt'
  | 'wet_asphalt'
  | 'gravel'
  | 'sand'
  | 'grass'
  | 'snow'
  | 'mud';

export interface SurfaceProperties {
  grip: number;
  rollingResistanceMult: number;
  bumpAmplitude: number;
}

export const ROAD_SURFACE_PROPERTIES: Record<RoadSurfaceType, SurfaceProperties> = {
  asphalt: { grip: 1.0, rollingResistanceMult: 1.0, bumpAmplitude: 0.004 },
  wet_asphalt: { grip: 0.74, rollingResistanceMult: 1.15, bumpAmplitude: 0.004 },
  gravel: { grip: 0.66, rollingResistanceMult: 1.85, bumpAmplitude: 0.032 },
  sand: { grip: 0.52, rollingResistanceMult: 2.6, bumpAmplitude: 0.028 },
  grass: { grip: 0.58, rollingResistanceMult: 2.1, bumpAmplitude: 0.024 },
  snow: { grip: 0.42, rollingResistanceMult: 2.2, bumpAmplitude: 0.018 },
  mud: { grip: 0.36, rollingResistanceMult: 3.1, bumpAmplitude: 0.04 },
};

export interface VehicleControlInput {
  throttle: number; // [0..1]
  brake: number; // [0..1]
  steer: number; // [-1..1] (+left, -right)
  handbrake: boolean;
  nitro: boolean;
  clutch?: boolean;
}

export interface WheelTelemetry {
  compression: number; // [0..1]
  loadN: number;
  slipRatio: number;
  lateralSlip: number;
  spinRad: number;
  steerRad: number;
  temperatureC: number;
  wear: number; // [0..1], 1 = worn out
  absActive: boolean;
  tcsActive: boolean;
}

export interface VehicleDamageState {
  bodyHealth: number; // [0..1]
  engineHealth: number; // [0..1]
  steeringBiasRad: number;
  leftHeadlightBroken: boolean;
  rightHeadlightBroken: boolean;
  puncturedWheelIndex: number; // -1 if none
}

export interface VehicleSimulationState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawRate: number;
  speedMs: number;
  forwardSpeedMs: number;
  lateralSpeedMs: number;
  rpm: number;
  horsepower: number;
  gear: number; // -1 = R, 0 = N, 1..6 = forward
  transmissionMode: 'auto' | 'manual';
  engineTempC: number;
  nitro: number;
  bodyRollRad: number;
  bodyPitchRad: number;
  isDrifting: boolean;
  absTriggered: boolean;
  tcsTriggered: boolean;
  escTriggered: boolean;
  surface: RoadSurfaceType;
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
  damage: VehicleDamageState;
}

const FIXED_TIMESTEP = 1 / 120;

function makeWheel(): WheelTelemetry {
  return {
    compression: 0.4,
    loadN: 3500,
    slipRatio: 0,
    lateralSlip: 0,
    spinRad: 0,
    steerRad: 0,
    temperatureC: 35,
    wear: 0,
    absActive: false,
    tcsActive: false,
  };
}

export function sampleTorqueCurve(curve: readonly TorquePoint[], rpm: number): number {
  if (curve.length === 0) return 0;
  if (rpm <= curve[0]!.rpm) return curve[0]!.torqueNm;
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i]!;
    const b = curve[i + 1]!;
    if (rpm <= b.rpm) {
      const t = (rpm - a.rpm) / Math.max(1, b.rpm - a.rpm);
      return lerp(a.torqueNm, b.torqueNm, t);
    }
  }
  return curve[curve.length - 1]!.torqueNm;
}

export class VehicleDynamics {
  spec: VehicleSpec;
  absEnabled = true;
  tcsEnabled = true;
  escEnabled = true;
  readonly state: VehicleSimulationState;

  private accumulator = 0;
  private steerAngle = 0;
  private shiftCooldown = 0;

  constructor(spec: VehicleSpec) {
    this.spec = spec;
    this.state = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: 0,
      yawRate: 0,
      speedMs: 0,
      forwardSpeedMs: 0,
      lateralSpeedMs: 0,
      rpm: spec.idleRpm,
      horsepower: 0,
      gear: 1,
      transmissionMode: 'auto',
      engineTempC: 84,
      nitro: 100,
      bodyRollRad: 0,
      bodyPitchRad: 0,
      isDrifting: false,
      absTriggered: false,
      tcsTriggered: false,
      escTriggered: false,
      surface: 'asphalt',
      wheels: [makeWheel(), makeWheel(), makeWheel(), makeWheel()],
      damage: {
        bodyHealth: 1,
        engineHealth: 1,
        steeringBiasRad: 0,
        leftHeadlightBroken: false,
        rightHeadlightBroken: false,
        puncturedWheelIndex: -1,
      },
    };
  }

  setSpec(spec: VehicleSpec): void {
    this.spec = spec;
    this.state.rpm = clamp(this.state.rpm, spec.idleRpm, spec.redlineRpm);
  }

  reset(x = 0, y = 0, z = 0, yaw = 0): void {
    const s = this.state;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = 0;
    s.vz = 0;
    s.yaw = yaw;
    s.yawRate = 0;
    s.speedMs = 0;
    s.forwardSpeedMs = 0;
    s.lateralSpeedMs = 0;
    s.rpm = this.spec.idleRpm;
    s.horsepower = 0;
    s.gear = 1;
    s.engineTempC = 84;
    s.nitro = 100;
    s.bodyRollRad = 0;
    s.bodyPitchRad = 0;
    s.isDrifting = false;
    s.absTriggered = false;
    s.tcsTriggered = false;
    s.escTriggered = false;
    this.steerAngle = 0;
    this.accumulator = 0;
    this.shiftCooldown = 0;
    for (const w of s.wheels) {
      w.compression = 0.4;
      w.slipRatio = 0;
      w.lateralSlip = 0;
      w.temperatureC = 35;
      w.wear = 0;
      w.absActive = false;
      w.tcsActive = false;
    }
    s.damage = {
      bodyHealth: 1,
      engineHealth: 1,
      steeringBiasRad: 0,
      leftHeadlightBroken: false,
      rightHeadlightBroken: false,
      puncturedWheelIndex: -1,
    };
  }

  shiftUp(): void {
    if (this.state.gear < 6) {
      this.state.gear = this.state.gear === -1 ? 0 : this.state.gear + 1;
      this.shiftCooldown = 0.18;
    }
  }

  shiftDown(): void {
    if (this.state.gear > -1) {
      this.state.gear = this.state.gear === 1 ? 0 : this.state.gear - 1;
      this.shiftCooldown = 0.18;
    }
  }

  applyCollisionImpulse(
    pushX: number,
    pushZ: number,
    impactSpeedMs: number,
  ): void {
    const s = this.state;
    s.vx = s.vx * 0.55 + pushX * Math.min(12, impactSpeedMs * 0.45);
    s.vz = s.vz * 0.55 + pushZ * Math.min(12, impactSpeedMs * 0.45);

    if (impactSpeedMs > 6) {
      const dmg = clamp((impactSpeedMs - 6) * 0.016, 0.02, 0.25);
      s.damage.bodyHealth = Math.max(0.15, s.damage.bodyHealth - dmg);
      s.damage.engineHealth = Math.max(0.25, s.damage.engineHealth - dmg * 0.55);
      if (s.damage.bodyHealth < 0.72) {
        s.damage.steeringBiasRad = clamp((Math.random() - 0.5) * 0.04, -0.03, 0.03);
      }
      if (s.damage.bodyHealth < 0.55 && !s.damage.leftHeadlightBroken) {
        s.damage.leftHeadlightBroken = true;
      }
      if (s.damage.bodyHealth < 0.35 && s.damage.puncturedWheelIndex === -1) {
        s.damage.puncturedWheelIndex = 1;
      }
    }
  }

  step(dt: number, input: VehicleControlInput, surface: RoadSurfaceType = 'asphalt'): void {
    this.state.surface = surface;
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.accumulator += clampedDt;
    while (this.accumulator >= FIXED_TIMESTEP) {
      this.stepFixed(FIXED_TIMESTEP, input, surface);
      this.accumulator -= FIXED_TIMESTEP;
    }
  }

  private stepFixed(
    dt: number,
    input: VehicleControlInput,
    surface: RoadSurfaceType,
  ): void {
    const s = this.state;
    const spec = this.spec;
    const surf = ROAD_SURFACE_PROPERTIES[surface];

    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);
    const rightX = Math.cos(s.yaw);
    const rightZ = -Math.sin(s.yaw);

    const forwardSpeed = s.vx * fwdX + s.vz * fwdZ;
    const lateralSpeed = s.vx * rightX + s.vz * rightZ;
    const speedAbs = Math.hypot(forwardSpeed, lateralSpeed);

    // Automatic transmission shifting & reverse handling
    let throttle = clamp(input.throttle, 0, 1);
    let brake = clamp(input.brake, 0, 1);

    if (s.transmissionMode === 'auto') {
      if (brake > 0.1 && forwardSpeed < 1.2 && throttle < 0.1) {
        s.gear = -1;
      } else if (s.gear === -1 && throttle > 0.1 && forwardSpeed > -1.0) {
        s.gear = 1;
      } else if (s.gear === 0 && throttle > 0.1) {
        s.gear = 1;
      }

      if (s.gear >= 1 && this.shiftCooldown <= 0) {
        if (s.rpm > spec.redlineRpm * 0.91 && s.gear < 6) {
          s.gear++;
          this.shiftCooldown = 0.22;
        } else if (s.rpm < spec.redlineRpm * 0.36 && s.gear > 1 && forwardSpeed > 3) {
          s.gear--;
          this.shiftCooldown = 0.22;
        }
      }
    }

    // In reverse gear, brake input drives backwards
    let driveThrottle = throttle;
    let effectiveBrake = brake;
    if (s.gear === -1 && s.transmissionMode === 'auto') {
      driveThrottle = brake;
      effectiveBrake = throttle;
    }

    // Nitro boost
    const usingNitro = input.nitro && s.nitro > 2 && driveThrottle > 0.2;
    if (usingNitro) {
      s.nitro = Math.max(0, s.nitro - 28 * dt);
    } else {
      s.nitro = Math.min(100, s.nitro + 8 * dt);
    }

    // Compute engine RPM from wheel angular velocity + clutch slip
    const gearRatio =
      s.gear === -1
        ? spec.reverseRatio
        : s.gear === 0
          ? 0
          : (spec.gearRatios[s.gear - 1] ?? 1);
    const wheelAngVel = forwardSpeed / Math.max(0.2, spec.wheelRadiusM);
    const coupledRpm = Math.abs(wheelAngVel * gearRatio * spec.finalDrive) * (60 / (2 * Math.PI));
    const freeRevRpm = spec.idleRpm + driveThrottle * (spec.redlineRpm - spec.idleRpm) * 0.88;
    const targetRpm =
      s.gear === 0 || input.clutch
        ? freeRevRpm
        : clamp(Math.max(spec.idleRpm + driveThrottle * 900, coupledRpm), spec.idleRpm, spec.redlineRpm);
    s.rpm = lerp(s.rpm, targetRpm, clamp(dt * 14, 0, 1));

    // Engine torque, horsepower, and thermal/damage scaling
    const baseTorque = sampleTorqueCurve(spec.torqueCurve, s.rpm);
    const nitroMult = usingNitro ? 1.48 : 1.0;
    const heatMult = s.engineTempC > 118 ? 0.82 : 1.0;
    const healthMult = 0.45 + 0.55 * s.damage.engineHealth;
    const effectiveTorque =
      s.gear === 0 || input.clutch
        ? 0
        : baseTorque * driveThrottle * nitroMult * heatMult * healthMult;

    s.horsepower = Math.round((Math.abs(effectiveTorque) * s.rpm) / 7127);
    const targetTemp = 82 + (s.rpm / spec.redlineRpm) * 28 + (usingNitro ? 16 : 0);
    s.engineTempC = lerp(s.engineTempC, targetTemp, dt * 0.35);

    const driveForceN =
      s.gear === 0
        ? 0
        : (effectiveTorque * gearRatio * spec.finalDrive * 0.92) / Math.max(0.2, spec.wheelRadiusM);

    // Speed-sensitive steering with damage bias
    const speedSteerScale = clamp(1 - speedAbs / 62, 0.28, 1.0);
    const targetSteer = input.steer * spec.maxSteerRad * speedSteerScale + s.damage.steeringBiasRad;
    this.steerAngle = lerp(this.steerAngle, targetSteer, clamp(dt * 11, 0, 1));

    // Weight transfer & 4-wheel suspension loads
    const staticWeightN = spec.massKg * 9.81;
    const longAccelEst = (driveForceN - Math.sign(forwardSpeed) * effectiveBrake * spec.maxBrakeForceN) / spec.massKg;
    const latAccelEst = forwardSpeed * s.yawRate;
    const longTransfer = clamp((longAccelEst / 9.81) * (spec.cgHeightM / spec.wheelbaseM) * 0.5, -0.35, 0.35);
    const latTransfer = clamp((latAccelEst / 9.81) * (spec.cgHeightM / spec.trackWidthM) * 0.5, -0.35, 0.35);

    const wheelLoadWeights = [
      0.25 - longTransfer - latTransfer, // FL
      0.25 - longTransfer + latTransfer, // FR
      0.25 + longTransfer - latTransfer, // RL
      0.25 + longTransfer + latTransfer, // RR
    ];

    s.absTriggered = false;
    s.tcsTriggered = false;
    s.escTriggered = false;

    let totalGripScale = 0;
    for (let i = 0; i < 4; i++) {
      const w = s.wheels[i]!;
      const loadFrac = clamp(wheelLoadWeights[i]!, 0.06, 0.48);
      w.loadN = staticWeightN * loadFrac;
      w.compression = clamp(loadFrac * 1.65, 0.08, 0.95);
      w.steerRad = i < 2 ? this.steerAngle : 0;
      w.spinRad += (forwardSpeed / Math.max(0.2, spec.wheelRadiusM)) * dt;

      const punctureMult = s.damage.puncturedWheelIndex === i ? 0.42 : 1.0;
      const wearMult = 1 - w.wear * 0.25;
      totalGripScale += punctureMult * wearMult * 0.25;
    }

    const combinedGrip = spec.baseTireGrip * surf.grip * totalGripScale;

    // Braking + ABS
    let brakeForceN = effectiveBrake * spec.maxBrakeForceN;
    if (input.handbrake) {
      brakeForceN = Math.max(brakeForceN, spec.maxBrakeForceN * 0.72);
    }
    if (this.absEnabled && effectiveBrake > 0.75 && speedAbs > 6 && surf.grip < 0.85) {
      // Pulse brake pressure to prevent lockup
      brakeForceN *= 0.86;
      s.absTriggered = true;
    }

    // TCS limiting excess wheelspin
    let tractionForceN = driveForceN;
    const maxLongTractionN = staticWeightN * combinedGrip * 0.95;
    if (Math.abs(tractionForceN) > maxLongTractionN) {
      if (this.tcsEnabled && !input.handbrake) {
        tractionForceN = Math.sign(tractionForceN) * maxLongTractionN;
        s.tcsTriggered = true;
      } else {
        tractionForceN = Math.sign(tractionForceN) * maxLongTractionN * 1.06;
      }
    }

    // Aerodynamic drag & rolling resistance
    const aeroDragN = 0.5 * 1.225 * spec.dragCoeff * spec.frontalAreaM2 * forwardSpeed * Math.abs(forwardSpeed);
    const rollingN = spec.rollingResistance * surf.rollingResistanceMult * staticWeightN * Math.sign(forwardSpeed);
    const engineBrakeN =
      driveThrottle < 0.05 && Math.abs(forwardSpeed) > 1.5 && s.gear > 0
        ? 450 * Math.sign(forwardSpeed)
        : 0;
    const signedBrakeN = Math.abs(forwardSpeed) > 0.15 ? Math.sign(forwardSpeed) * brakeForceN : 0;

    const netLongForceN = tractionForceN - signedBrakeN - aeroDragN - rollingN - engineBrakeN;
    let nextForward = forwardSpeed + (netLongForceN / spec.massKg) * dt;
    if (Math.abs(forwardSpeed) <= 0.4 && effectiveBrake > 0.2 && driveThrottle < 0.1 && s.gear !== -1) {
      nextForward = 0;
    }

    // Yaw rate & lateral grip (FWD/RWD/AWD + handbrake drift + ESC)
    const speedFactor = clamp(Math.abs(nextForward) / 6.5, 0, 1);
    const turnDir = nextForward >= -0.3 ? 1 : -1;
    const drivetrainTurnBias = spec.drivetrain === 'RWD' ? 1.08 : spec.drivetrain === 'FWD' ? 0.95 : 1.02;
    const targetYawRate =
      this.steerAngle *
      (input.handbrake ? 3.35 : 2.45) *
      drivetrainTurnBias *
      speedFactor *
      turnDir;

    s.yawRate = lerp(s.yawRate, targetYawRate, clamp(dt * 10, 0, 1));
    s.yaw += s.yawRate * dt;

    let lateralGripRate = (input.handbrake ? 2.1 : 8.2) * combinedGrip;
    if (this.escEnabled && !input.handbrake && Math.abs(lateralSpeed) > 4.5) {
      lateralGripRate *= 1.35;
      s.escTriggered = true;
    }
    const nextLateral = lateralSpeed * Math.max(0, 1 - lateralGripRate * dt);

    const nFwdX = Math.sin(s.yaw);
    const nFwdZ = Math.cos(s.yaw);
    const nRightX = Math.cos(s.yaw);
    const nRightZ = -Math.sin(s.yaw);

    s.vx = nFwdX * nextForward + nRightX * nextLateral;
    s.vz = nFwdZ * nextForward + nRightZ * nextLateral;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.forwardSpeedMs = nextForward;
    s.lateralSpeedMs = nextLateral;
    s.speedMs = Math.hypot(s.vx, s.vz);
    s.isDrifting = Math.abs(nextLateral) > 2.8 || (input.handbrake && s.speedMs > 4.5);

    // Tire thermal & wear updates
    const slipEnergy = Math.abs(nextLateral) * 0.15 + (s.tcsTriggered ? 0.6 : 0) + (s.isDrifting ? 1.2 : 0);
    for (let i = 0; i < 4; i++) {
      const w = s.wheels[i]!;
      w.absActive = s.absTriggered;
      w.tcsActive = s.tcsTriggered && (spec.drivetrain === 'AWD' || (spec.drivetrain === 'FWD' ? i < 2 : i >= 2));
      w.slipRatio = clamp(Math.abs(nextLateral) / Math.max(2, s.speedMs), 0, 1);
      w.lateralSlip = nextLateral;
      w.temperatureC = lerp(w.temperatureC, 34 + slipEnergy * 38 + s.speedMs * 0.45, dt * 0.4);
      w.wear = Math.min(1, w.wear + (slipEnergy * 0.00045 + s.speedMs * 0.00001) * dt);
    }

    // Body roll & pitch from suspension response
    const targetRoll = clamp(-this.steerAngle * clamp(nextForward / 22, -1, 1) * 0.14, -0.14, 0.14);
    const targetPitch = clamp(-(netLongForceN / spec.massKg) * 0.008, -0.08, 0.08);
    s.bodyRollRad = lerp(s.bodyRollRad, targetRoll, clamp(dt * 9, 0, 1));
    s.bodyPitchRad = lerp(s.bodyPitchRad, targetPitch, clamp(dt * 9, 0, 1));
  }
}
