import {z} from 'zod';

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

export const SoundSignature = z.object({
  shot: SoundProfile,
  holster: SoundProfile.nullable(),
  minDrawMs: z.number().int().min(0).max(5000).nullable(),
  fastestDrawMs: z.number().int().min(0).max(10_000).nullable(),
});
export type SoundSignature = z.infer<typeof SoundSignature>;

export const Calibration = z.object({
  noiseFloorDb: Db,
  thresholdDb: Db,
  riseDb: z.number().finite().min(0).max(120),
  peaksDb: z.array(Db).min(1).max(20),
  sound: SoundSignature,
});
export type Calibration = z.infer<typeof Calibration>;

const WeaponName = z.string().trim().min(1, 'Give the weapon a name').max(60);

export const CreateWeaponInput = z.object({name: WeaponName, calibration: Calibration});
export type CreateWeaponInput = z.infer<typeof CreateWeaponInput>;

export const UpdateWeaponInput = z
  .object({name: WeaponName.optional(), calibration: Calibration.optional()})
  .refine(v => v.name !== undefined || v.calibration !== undefined, 'Nothing to change');
export type UpdateWeaponInput = z.infer<typeof UpdateWeaponInput>;

export interface Weapon extends Calibration {
  id: string;
  name: string;
  calibratedAt: string;
  createdAt: string;
}
