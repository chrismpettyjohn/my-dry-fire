import {z} from 'zod';

export const SHOT_COUNTS = [1, 3, 5, 10] as const;
export const MAX_SHOTS = 50;

export const ShotInput = z.object({
  timeMs: z.number().int().min(0).max(60_000).nullable(),
  peakDb: z.number().finite().min(-160).max(0).nullable(),
});
export type ShotInput = z.infer<typeof ShotInput>;

export const CreateSessionInput = z
  .object({
    weaponId: z.string().uuid(),
    startedAt: z.string().datetime({offset: true}),
    delayMinMs: z.number().int().min(0).max(60_000),
    delayMaxMs: z.number().int().min(0).max(60_000),
    shots: z.array(ShotInput).min(1).max(MAX_SHOTS),
  })
  .refine(v => v.delayMaxMs >= v.delayMinMs, 'delayMaxMs must be at least delayMinMs');
export type CreateSessionInput = z.infer<typeof CreateSessionInput>;

export interface SessionSummary {
  id: string;
  weaponId: string | null;
  weaponName: string;
  startedAt: string;
  shotCount: number;
  hitCount: number;
  avgMs: number | null;
  bestMs: number | null;
}

export interface Shot {
  index: number;
  timeMs: number | null;
  peakDb: number | null;
}

export interface SessionDetail extends SessionSummary {
  delayMinMs: number;
  delayMaxMs: number;
  shots: Shot[];
}

export const SessionsQuery = z.object({
  weaponId: z.string().uuid().optional(),
  before: z.string().datetime({offset: true}).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type SessionsQuery = z.infer<typeof SessionsQuery>;

export interface SessionsPage {
  sessions: SessionSummary[];
  nextBefore: string | null;
}

export const StatsQuery = z.object({weaponId: z.string().uuid().optional()});
export type StatsQuery = z.infer<typeof StatsQuery>;

export interface TrainingStats {
  sessions: number;
  shots: number;
  hits: number;
  avgMs: number | null;
  bestMs: number | null;
}
