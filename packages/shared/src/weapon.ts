import {z} from 'zod';

export const CALIBRATION_SHOTS = 5;

const Db = z.number().finite().min(-160).max(0);

export const Calibration = z.object({
  noiseFloorDb: Db,
  thresholdDb: Db,
  riseDb: z.number().finite().min(0).max(120),
  peaksDb: z.array(Db).min(1).max(20),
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
