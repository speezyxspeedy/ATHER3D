export type VehicleClassId =
  | 'sports'
  | 'supercar'
  | 'hypercar'
  | 'sedan'
  | 'suv'
  | 'truck'
  | 'muscle'
  | 'hatchback'
  | 'classic'
  | 'offroad'
  | 'race';

export type DrivetrainType = 'FWD' | 'RWD' | 'AWD';
export type PaintFinish = 'metallic' | 'matte' | 'pearl' | 'carbon';
export type TireCompound = 'street' | 'sport' | 'slick' | 'offroad';

export interface TorquePoint {
  rpm: number;
  torqueNm: number;
}

export interface VehicleSpec {
  id: VehicleClassId;
  name: string;
  categoryLabel: string;
  massKg: number;
  lengthM: number;
  widthM: number;
  heightM: number;
  wheelbaseM: number;
  trackWidthM: number;
  wheelRadiusM: number;
  wheelWidthM: number;
  cgHeightM: number;
  drivetrain: DrivetrainType;
  maxSteerRad: number;
  springStiffness: number;
  damperRate: number;
  suspensionRestM: number;
  suspensionTravelM: number;
  baseTireGrip: number;
  dragCoeff: number;
  frontalAreaM2: number;
  rollingResistance: number;
  maxBrakeForceN: number;
  idleRpm: number;
  redlineRpm: number;
  finalDrive: number;
  gearRatios: readonly number[];
  reverseRatio: number;
  torqueCurve: readonly TorquePoint[];
  defaultColorHex: number;
  hasSpoiler: boolean;
}

export interface VehicleCustomization {
  vehicleId: VehicleClassId;
  paintHex: number;
  paintFinish: PaintFinish;
  rimStyle: 'sport_5' | 'mesh_10' | 'offroad_6';
  spoilerTier: 0 | 1 | 2;
  engineStage: 1 | 2 | 3;
  suspensionStage: 1 | 2 | 3;
  brakeStage: 1 | 2 | 3;
  gearboxStage: 1 | 2 | 3;
  tireCompound: TireCompound;
}

export const DEFAULT_CUSTOMIZATION: VehicleCustomization = {
  vehicleId: 'sports',
  paintHex: 0xe63946,
  paintFinish: 'metallic',
  rimStyle: 'sport_5',
  spoilerTier: 1,
  engineStage: 1,
  suspensionStage: 1,
  brakeStage: 1,
  gearboxStage: 1,
  tireCompound: 'sport',
};

export const VEHICLE_CATALOG: Record<VehicleClassId, VehicleSpec> = {
  sports: {
    id: 'sports',
    name: 'Apex GT-R Coupe',
    categoryLabel: 'Sports Car',
    massKg: 1420,
    lengthM: 4.35,
    widthM: 1.92,
    heightM: 1.28,
    wheelbaseM: 2.66,
    trackWidthM: 1.68,
    wheelRadiusM: 0.35,
    wheelWidthM: 0.27,
    cgHeightM: 0.46,
    drivetrain: 'RWD',
    maxSteerRad: 0.56,
    springStiffness: 42000,
    damperRate: 4200,
    suspensionRestM: 0.34,
    suspensionTravelM: 0.16,
    baseTireGrip: 1.12,
    dragCoeff: 0.31,
    frontalAreaM2: 2.08,
    rollingResistance: 0.015,
    maxBrakeForceN: 14500,
    idleRpm: 850,
    redlineRpm: 7800,
    finalDrive: 3.7,
    gearRatios: [3.4, 2.25, 1.58, 1.19, 0.96, 0.78],
    reverseRatio: -3.2,
    torqueCurve: [
      { rpm: 850, torqueNm: 260 },
      { rpm: 2500, torqueNm: 395 },
      { rpm: 4800, torqueNm: 470 },
      { rpm: 6500, torqueNm: 445 },
      { rpm: 7800, torqueNm: 365 },
    ],
    defaultColorHex: 0xe63946,
    hasSpoiler: true,
  },
  supercar: {
    id: 'supercar',
    name: 'Valkyrie X9 Hyper',
    categoryLabel: 'Supercar',
    massKg: 1320,
    lengthM: 4.48,
    widthM: 2.02,
    heightM: 1.14,
    wheelbaseM: 2.72,
    trackWidthM: 1.76,
    wheelRadiusM: 0.36,
    wheelWidthM: 0.31,
    cgHeightM: 0.39,
    drivetrain: 'AWD',
    maxSteerRad: 0.52,
    springStiffness: 56000,
    damperRate: 5400,
    suspensionRestM: 0.28,
    suspensionTravelM: 0.12,
    baseTireGrip: 1.28,
    dragCoeff: 0.28,
    frontalAreaM2: 1.92,
    rollingResistance: 0.014,
    maxBrakeForceN: 18500,
    idleRpm: 1000,
    redlineRpm: 8800,
    finalDrive: 3.9,
    gearRatios: [3.35, 2.32, 1.72, 1.31, 1.04, 0.84],
    reverseRatio: -3.1,
    torqueCurve: [
      { rpm: 1000, torqueNm: 340 },
      { rpm: 3200, torqueNm: 560 },
      { rpm: 5800, torqueNm: 690 },
      { rpm: 7600, torqueNm: 650 },
      { rpm: 8800, torqueNm: 530 },
    ],
    defaultColorHex: 0x2b9eff,
    hasSpoiler: true,
  },
  sedan: {
    id: 'sedan',
    name: 'Monarch S500',
    categoryLabel: 'Executive Sedan',
    massKg: 1680,
    lengthM: 4.72,
    widthM: 1.88,
    heightM: 1.44,
    wheelbaseM: 2.84,
    trackWidthM: 1.64,
    wheelRadiusM: 0.35,
    wheelWidthM: 0.24,
    cgHeightM: 0.52,
    drivetrain: 'RWD',
    maxSteerRad: 0.58,
    springStiffness: 35000,
    damperRate: 3800,
    suspensionRestM: 0.38,
    suspensionTravelM: 0.18,
    baseTireGrip: 1.02,
    dragCoeff: 0.29,
    frontalAreaM2: 2.24,
    rollingResistance: 0.015,
    maxBrakeForceN: 13500,
    idleRpm: 750,
    redlineRpm: 6800,
    finalDrive: 3.35,
    gearRatios: [3.6, 2.2, 1.48, 1.12, 0.9, 0.72],
    reverseRatio: -3.4,
    torqueCurve: [
      { rpm: 750, torqueNm: 240 },
      { rpm: 2200, torqueNm: 380 },
      { rpm: 4200, torqueNm: 420 },
      { rpm: 5800, torqueNm: 385 },
      { rpm: 6800, torqueNm: 310 },
    ],
    defaultColorHex: 0x64748b,
    hasSpoiler: false,
  },
  suv: {
    id: 'suv',
    name: 'Atlas Trail 4x4',
    categoryLabel: 'Off-Road SUV',
    massKg: 2180,
    lengthM: 4.78,
    widthM: 2.0,
    heightM: 1.78,
    wheelbaseM: 2.86,
    trackWidthM: 1.74,
    wheelRadiusM: 0.42,
    wheelWidthM: 0.28,
    cgHeightM: 0.68,
    drivetrain: 'AWD',
    maxSteerRad: 0.6,
    springStiffness: 38000,
    damperRate: 4400,
    suspensionRestM: 0.48,
    suspensionTravelM: 0.26,
    baseTireGrip: 1.06,
    dragCoeff: 0.4,
    frontalAreaM2: 2.95,
    rollingResistance: 0.019,
    maxBrakeForceN: 16200,
    idleRpm: 700,
    redlineRpm: 6200,
    finalDrive: 3.9,
    gearRatios: [3.95, 2.42, 1.62, 1.18, 0.92, 0.74],
    reverseRatio: -3.6,
    torqueCurve: [
      { rpm: 700, torqueNm: 360 },
      { rpm: 2000, torqueNm: 540 },
      { rpm: 3600, torqueNm: 575 },
      { rpm: 5000, torqueNm: 495 },
      { rpm: 6200, torqueNm: 390 },
    ],
    defaultColorHex: 0x2d6a4f,
    hasSpoiler: false,
  },
  hatchback: {
    id: 'hatchback',
    name: 'RS-3 Rally Hatch',
    categoryLabel: 'Hot Hatchback',
    massKg: 1240,
    lengthM: 4.08,
    widthM: 1.82,
    heightM: 1.4,
    wheelbaseM: 2.54,
    trackWidthM: 1.6,
    wheelRadiusM: 0.33,
    wheelWidthM: 0.23,
    cgHeightM: 0.48,
    drivetrain: 'FWD',
    maxSteerRad: 0.62,
    springStiffness: 36000,
    damperRate: 3600,
    suspensionRestM: 0.35,
    suspensionTravelM: 0.17,
    baseTireGrip: 1.08,
    dragCoeff: 0.33,
    frontalAreaM2: 2.12,
    rollingResistance: 0.015,
    maxBrakeForceN: 12800,
    idleRpm: 800,
    redlineRpm: 7200,
    finalDrive: 3.85,
    gearRatios: [3.55, 2.18, 1.52, 1.14, 0.91, 0.75],
    reverseRatio: -3.3,
    torqueCurve: [
      { rpm: 800, torqueNm: 195 },
      { rpm: 2600, torqueNm: 325 },
      { rpm: 4500, torqueNm: 360 },
      { rpm: 6000, torqueNm: 335 },
      { rpm: 7200, torqueNm: 265 },
    ],
    defaultColorHex: 0xf4a261,
    hasSpoiler: true,
  },
  truck: {
    id: 'truck',
    name: 'Titan Hauler V8',
    categoryLabel: 'Utility Truck',
    massKg: 2540,
    lengthM: 5.25,
    widthM: 2.08,
    heightM: 1.88,
    wheelbaseM: 3.24,
    trackWidthM: 1.82,
    wheelRadiusM: 0.44,
    wheelWidthM: 0.3,
    cgHeightM: 0.74,
    drivetrain: 'AWD',
    maxSteerRad: 0.56,
    springStiffness: 46000,
    damperRate: 5100,
    suspensionRestM: 0.52,
    suspensionTravelM: 0.28,
    baseTireGrip: 1.02,
    dragCoeff: 0.44,
    frontalAreaM2: 3.35,
    rollingResistance: 0.022,
    maxBrakeForceN: 18500,
    idleRpm: 650,
    redlineRpm: 5800,
    finalDrive: 4.1,
    gearRatios: [4.1, 2.52, 1.68, 1.22, 0.94, 0.76],
    reverseRatio: -3.8,
    torqueCurve: [
      { rpm: 650, torqueNm: 440 },
      { rpm: 1800, torqueNm: 680 },
      { rpm: 3200, torqueNm: 720 },
      { rpm: 4600, torqueNm: 610 },
      { rpm: 5800, torqueNm: 470 },
    ],
    defaultColorHex: 0x3a5a8c,
    hasSpoiler: false,
  },
  hypercar: {
    id: 'hypercar',
    name: 'Aether One GT-R',
    categoryLabel: 'Hypercar',
    massKg: 1180,
    lengthM: 4.58,
    widthM: 2.06,
    heightM: 1.09,
    wheelbaseM: 2.74,
    trackWidthM: 1.8,
    wheelRadiusM: 0.36,
    wheelWidthM: 0.33,
    cgHeightM: 0.36,
    drivetrain: 'AWD',
    maxSteerRad: 0.48,
    springStiffness: 68000,
    damperRate: 6200,
    suspensionRestM: 0.25,
    suspensionTravelM: 0.1,
    baseTireGrip: 1.38,
    dragCoeff: 0.27,
    frontalAreaM2: 1.88,
    rollingResistance: 0.013,
    maxBrakeForceN: 22000,
    idleRpm: 1200,
    redlineRpm: 9400,
    finalDrive: 4.05,
    gearRatios: [3.25, 2.3, 1.75, 1.38, 1.12, 0.92, 0.78],
    reverseRatio: -3.0,
    torqueCurve: [
      { rpm: 1200, torqueNm: 420 },
      { rpm: 3600, torqueNm: 680 },
      { rpm: 6400, torqueNm: 840 },
      { rpm: 8200, torqueNm: 790 },
      { rpm: 9400, torqueNm: 640 },
    ],
    defaultColorHex: 0x0ea5e9,
    hasSpoiler: true,
  },
  muscle: {
    id: 'muscle',
    name: 'Vanguard V8 Boss',
    categoryLabel: 'Muscle Car',
    massKg: 1720,
    lengthM: 4.82,
    widthM: 1.94,
    heightM: 1.36,
    wheelbaseM: 2.78,
    trackWidthM: 1.66,
    wheelRadiusM: 0.36,
    wheelWidthM: 0.28,
    cgHeightM: 0.49,
    drivetrain: 'RWD',
    maxSteerRad: 0.56,
    springStiffness: 40000,
    damperRate: 4100,
    suspensionRestM: 0.36,
    suspensionTravelM: 0.18,
    baseTireGrip: 1.05,
    dragCoeff: 0.36,
    frontalAreaM2: 2.26,
    rollingResistance: 0.016,
    maxBrakeForceN: 14200,
    idleRpm: 750,
    redlineRpm: 6600,
    finalDrive: 3.55,
    gearRatios: [3.38, 2.16, 1.48, 1.12, 0.88, 0.69],
    reverseRatio: -3.2,
    torqueCurve: [
      { rpm: 750, torqueNm: 390 },
      { rpm: 2200, torqueNm: 585 },
      { rpm: 4200, torqueNm: 640 },
      { rpm: 5600, torqueNm: 570 },
      { rpm: 6600, torqueNm: 450 },
    ],
    defaultColorHex: 0xf59e0b,
    hasSpoiler: true,
  },
  classic: {
    id: 'classic',
    name: 'Stirling 275 GT',
    categoryLabel: 'Classic Coupe',
    massKg: 1120,
    lengthM: 4.32,
    widthM: 1.74,
    heightM: 1.28,
    wheelbaseM: 2.48,
    trackWidthM: 1.46,
    wheelRadiusM: 0.33,
    wheelWidthM: 0.2,
    cgHeightM: 0.45,
    drivetrain: 'RWD',
    maxSteerRad: 0.6,
    springStiffness: 31000,
    damperRate: 3200,
    suspensionRestM: 0.37,
    suspensionTravelM: 0.19,
    baseTireGrip: 0.94,
    dragCoeff: 0.38,
    frontalAreaM2: 1.94,
    rollingResistance: 0.016,
    maxBrakeForceN: 11200,
    idleRpm: 800,
    redlineRpm: 7400,
    finalDrive: 3.77,
    gearRatios: [3.2, 2.1, 1.46, 1.1, 0.89],
    reverseRatio: -3.3,
    torqueCurve: [
      { rpm: 800, torqueNm: 190 },
      { rpm: 2800, torqueNm: 295 },
      { rpm: 5200, torqueNm: 345 },
      { rpm: 6600, torqueNm: 320 },
      { rpm: 7400, torqueNm: 260 },
    ],
    defaultColorHex: 0xb91c1c,
    hasSpoiler: false,
  },
  offroad: {
    id: 'offroad',
    name: 'Nomad Baja Trophy',
    categoryLabel: 'Off-Road Raid',
    massKg: 2120,
    lengthM: 4.96,
    widthM: 2.16,
    heightM: 1.92,
    wheelbaseM: 3.06,
    trackWidthM: 1.92,
    wheelRadiusM: 0.48,
    wheelWidthM: 0.34,
    cgHeightM: 0.72,
    drivetrain: 'AWD',
    maxSteerRad: 0.62,
    springStiffness: 34000,
    damperRate: 4800,
    suspensionRestM: 0.58,
    suspensionTravelM: 0.36,
    baseTireGrip: 1.14,
    dragCoeff: 0.43,
    frontalAreaM2: 3.1,
    rollingResistance: 0.024,
    maxBrakeForceN: 17400,
    idleRpm: 800,
    redlineRpm: 6500,
    finalDrive: 4.3,
    gearRatios: [4.0, 2.48, 1.65, 1.2, 0.93, 0.75],
    reverseRatio: -3.7,
    torqueCurve: [
      { rpm: 800, torqueNm: 410 },
      { rpm: 2400, torqueNm: 640 },
      { rpm: 4200, torqueNm: 710 },
      { rpm: 5600, torqueNm: 630 },
      { rpm: 6500, torqueNm: 510 },
    ],
    defaultColorHex: 0xd97706,
    hasSpoiler: false,
  },
  race: {
    id: 'race',
    name: 'LMP-R Prototype GT3',
    categoryLabel: 'Track Race Car',
    massKg: 1190,
    lengthM: 4.64,
    widthM: 2.04,
    heightM: 1.12,
    wheelbaseM: 2.76,
    trackWidthM: 1.78,
    wheelRadiusM: 0.35,
    wheelWidthM: 0.34,
    cgHeightM: 0.34,
    drivetrain: 'RWD',
    maxSteerRad: 0.46,
    springStiffness: 76000,
    damperRate: 6800,
    suspensionRestM: 0.24,
    suspensionTravelM: 0.09,
    baseTireGrip: 1.45,
    dragCoeff: 0.34,
    frontalAreaM2: 1.96,
    rollingResistance: 0.014,
    maxBrakeForceN: 24500,
    idleRpm: 1400,
    redlineRpm: 9200,
    finalDrive: 4.15,
    gearRatios: [3.15, 2.28, 1.76, 1.4, 1.16, 0.96],
    reverseRatio: -2.9,
    torqueCurve: [
      { rpm: 1400, torqueNm: 360 },
      { rpm: 4000, torqueNm: 580 },
      { rpm: 6800, torqueNm: 675 },
      { rpm: 8400, torqueNm: 640 },
      { rpm: 9200, torqueNm: 560 },
    ],
    defaultColorHex: 0x10b981,
    hasSpoiler: true,
  },
};

const TIRE_GRIP_MULTIPLIER: Record<TireCompound, number> = {
  street: 1.0,
  sport: 1.12,
  slick: 1.26,
  offroad: 1.04,
};

export function computeEffectiveVehicleSpec(
  customization: VehicleCustomization,
): VehicleSpec {
  const base = VEHICLE_CATALOG[customization.vehicleId];
  const engineMult = 1 + (customization.engineStage - 1) * 0.16;
  const suspMult = 1 + (customization.suspensionStage - 1) * 0.15;
  const brakeMult = 1 + (customization.brakeStage - 1) * 0.18;
  const finalDriveMult = 1 + (customization.gearboxStage - 1) * 0.06;
  const aeroBonus = customization.spoilerTier * 0.04;
  const tireMult = TIRE_GRIP_MULTIPLIER[customization.tireCompound];

  return {
    ...base,
    massKg: Math.round(base.massKg - (customization.engineStage - 1) * 20),
    springStiffness: Math.round(base.springStiffness * suspMult),
    damperRate: Math.round(base.damperRate * (1 + (customization.suspensionStage - 1) * 0.12)),
    maxBrakeForceN: Math.round(base.maxBrakeForceN * brakeMult),
    baseTireGrip: Number((base.baseTireGrip * tireMult + aeroBonus).toFixed(3)),
    finalDrive: Number((base.finalDrive * finalDriveMult).toFixed(2)),
    hasSpoiler: base.hasSpoiler || customization.spoilerTier > 0,
    torqueCurve: base.torqueCurve.map((pt) => ({
      rpm: pt.rpm,
      torqueNm: Math.round(pt.torqueNm * engineMult),
    })),
  };
}
