import {z} from 'zod';

export const CALIBRATION_HOLSTERS = 5;
export const CALIBRATION_SHOTS = 5;
export const CALIBRATION_DRAWS = 5;

const Db = z.number().finite().min(-160).max(0);

export const SoundFeatures = z.object({
  peakDb: Db,
  durationMs: z.number().finite().min(0).max(1000),
  brightDb: z.number().finite().min(-160).max(20),
  zcr: z.number().finite().min(0).max(1),
});
export type SoundFeatures = z.infer<typeof SoundFeatures>;

export const SoundProfile = z.object({
  n: z.number().int().min(1).max(100),
  mean: SoundFeatures,
  sd: SoundFeatures,
});
export type SoundProfile = z.infer<typeof SoundProfile>;

export const RoomCalibration = z.object({noiseFloorDb: Db});
export type RoomCalibration = z.infer<typeof RoomCalibration>;

export const HolsterCalibration = z.object({draw: SoundProfile.nullable(), tuck: SoundProfile.nullable()});
export type HolsterCalibration = z.infer<typeof HolsterCalibration>;

export const ShotCalibration = z.object({
  peaksDb: z.array(Db).min(1).max(20),
  riseDb: z.number().finite().min(0).max(120),
  profile: SoundProfile,
  fastestDrawMs: z.number().int().min(0).max(10_000),
  minDrawMs: z.number().int().min(0).max(5000),
});
export type ShotCalibration = z.infer<typeof ShotCalibration>;

const WeaponName = z.string().trim().min(1, 'Give the weapon a name').max(60);

export const CreateWeaponInput = z.object({name: WeaponName, room: RoomCalibration, holster: HolsterCalibration, shot: ShotCalibration});
export type CreateWeaponInput = z.infer<typeof CreateWeaponInput>;

export const UpdateWeaponInput = z
  .object({
    name: WeaponName.optional(),
    room: RoomCalibration.optional(),
    holster: HolsterCalibration.optional(),
    shot: ShotCalibration.optional(),
  })
  .refine(v => Object.values(v).some(x => x !== undefined), 'Nothing to change');
export type UpdateWeaponInput = z.infer<typeof UpdateWeaponInput>;

type Calibrated<T> = T & {calibratedAt: string};

export interface Weapon {
  id: string;
  name: string;
  room: Calibrated<RoomCalibration>;
  holster: Calibrated<HolsterCalibration> | null;
  shot: Calibrated<ShotCalibration> | null;
  createdAt: string;
}
