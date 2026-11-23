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

const Uuid = z.string().uuid();
const Instant = z.string().datetime({offset: true});

export const sessionCursor = (startedAt: string, id: string) => `${startedAt}~${id}`;

const SessionCursor = z
  .string()
  .max(100)
  .transform((v, ctx) => {
    const [startedAt, id, extra] = v.split('~');
    if (extra !== undefined || !Instant.safeParse(startedAt).success || !Uuid.safeParse(id).success) {
      ctx.addIssue({code: z.ZodIssueCode.custom, message: 'Invalid cursor'});
      return z.NEVER;
    }
    return {startedAt: startedAt!, id: id!};
  });

export const SessionsQuery = z.object({
  weaponId: Uuid.optional(),
  cursor: SessionCursor.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type SessionsQuery = z.infer<typeof SessionsQuery>;

export interface SessionsPage {
  sessions: SessionSummary[];
  next: string | null;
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
