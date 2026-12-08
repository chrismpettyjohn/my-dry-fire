import {DB, type Db} from '../db/db.module';
import {sessions, shots} from '../db/schema';
import {RealtimeService} from '@ex-operato/api-kit';
import {WeaponService} from '../weapon/weapon.service';
import {and, asc, count, desc, eq, lt, min, or, sql} from 'drizzle-orm';
import {ConflictException, Inject, Injectable, NotFoundException} from '@nestjs/common';
import {
  type CreateSessionInput,
  type SessionDetail,
  type SessionsPage,
  type SessionsQuery,
  type SessionSummary,
  sessionCursor,
  type TrainingStats,
} from '@dryfire/shared';

type SessionRow = typeof sessions.$inferSelect;

const before = (c: {startedAt: string; id: string}) => {
  const at = new Date(c.startedAt);
  return or(lt(sessions.startedAt, at), and(eq(sessions.startedAt, at), lt(sessions.id, c.id)));
};

const totals = (list: {timeMs: number | null}[]) => {
  const times = list.map(s => s.timeMs).filter((t): t is number => t !== null);
  return {
    shotCount: list.length,
    hitCount: times.length,
    avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    bestMs: times.length ? Math.min(...times) : null,
  };
};

const toSummary = (r: SessionRow): SessionSummary => ({
  id: r.id,
  weaponId: r.weaponId,
  weaponName: r.weaponName,
  startedAt: r.startedAt.toISOString(),
  shotCount: r.shotCount,
  hitCount: r.hitCount,
  avgMs: r.avgMs,
  bestMs: r.bestMs,
});

@Injectable()
export class SessionService {
  constructor(
    @Inject(DB) private db: Db,
    private weapons: WeaponService,
    private realtime: RealtimeService,
  ) {}

  async page(userId: string, q: SessionsQuery): Promise<SessionsPage> {
    const rows = await this.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, userId), q.weaponId ? eq(sessions.weaponId, q.weaponId) : undefined, q.cursor ? before(q.cursor) : undefined))
      .orderBy(desc(sessions.startedAt), desc(sessions.id))
      .limit(q.limit + 1);
    const more = rows.length > q.limit;
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {sessions: page.map(toSummary), next: more && last ? sessionCursor(last.startedAt.toISOString(), last.id) : null};
  }

  async detail(userId: string, id: string): Promise<SessionDetail> {
    const [row] = await this.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.userId, userId)));
    if (!row) throw new NotFoundException('Session not found');
    const list = await this.db
      .select({index: shots.index, timeMs: shots.timeMs, peakDb: shots.peakDb})
      .from(shots)
      .where(eq(shots.sessionId, id))
      .orderBy(asc(shots.index));
    return {...toSummary(row), delayMinMs: row.delayMinMs, delayMaxMs: row.delayMaxMs, shots: list};
  }

  async create(userId: string, input: CreateSessionInput): Promise<SessionDetail> {
    const weapon = await this.weapons.get(userId, input.weaponId);
    const id = await this.db.transaction(async tx => {
      const [row] = await tx
        .insert(sessions)
        .values({
          userId,
          weaponId: weapon.id,
          weaponName: weapon.name,
          startedAt: new Date(input.startedAt),
          delayMinMs: input.delayMinMs,
          delayMaxMs: input.delayMaxMs,
          ...totals(input.shots),
        })
        .returning({id: sessions.id});
      await tx.insert(shots).values(input.shots.map((s, index) => ({sessionId: row!.id, index, timeMs: s.timeMs, peakDb: s.peakDb})));
      return row!.id;
    });
    this.changed(userId);
    return this.detail(userId, id);
  }

  async removeShot(userId: string, id: string, index: number): Promise<SessionDetail> {
    await this.db.transaction(async tx => {
      const [row] = await tx
        .select({id: sessions.id})
        .from(sessions)
        .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
        .for('update');
      if (!row) throw new NotFoundException('Session not found');
      const list = await tx.select({timeMs: shots.timeMs, peakDb: shots.peakDb}).from(shots).where(eq(shots.sessionId, id)).orderBy(asc(shots.index));
      if (index >= list.length) throw new NotFoundException('Shot not found');
      if (list.length === 1) throw new ConflictException('This is the only shot. Delete the session instead.');
      const kept = list.filter((_, i) => i !== index);
      await tx.delete(shots).where(eq(shots.sessionId, id));
      await tx.insert(shots).values(kept.map((s, i) => ({sessionId: id, index: i, timeMs: s.timeMs, peakDb: s.peakDb})));
      await tx.update(sessions).set(totals(kept)).where(eq(sessions.id, id));
    });
    this.changed(userId);
    return this.detail(userId, id);
  }

  async remove(userId: string, id: string) {
    const deleted = await this.db
      .delete(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
      .returning({id: sessions.id});
    if (!deleted.length) throw new NotFoundException('Session not found');
    this.changed(userId);
  }

  async stats(userId: string, weaponId?: string): Promise<TrainingStats> {
    const scope = and(eq(sessions.userId, userId), weaponId ? eq(sessions.weaponId, weaponId) : undefined);
    const [s] = await this.db.select({sessions: count()}).from(sessions).where(scope);
    const [t] = await this.db
      .select({
        shots: count(),
        hits: count(shots.timeMs),
        avgMs: sql<number | null>`round(avg(${shots.timeMs}))::int`,
        bestMs: min(shots.timeMs),
      })
      .from(shots)
      .innerJoin(sessions, eq(sessions.id, shots.sessionId))
      .where(scope);
    return {sessions: s!.sessions, shots: t!.shots, hits: t!.hits, avgMs: t!.avgMs, bestMs: t!.bestMs};
  }

  private changed(userId: string) {
    this.realtime.notify(userId, {type: 'sessions'});
  }
}
