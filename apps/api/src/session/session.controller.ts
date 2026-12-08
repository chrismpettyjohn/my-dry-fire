import {SessionService} from './session.service';
import {UserId, ZodBody, ZodQuery} from '@ex-operato/api-kit';
import {Controller, Delete, Get, Param, NotFoundException, ParseIntPipe, ParseUUIDPipe, Post} from '@nestjs/common';
import {CreateSessionInput, type SessionDetail, type SessionsPage, SessionsQuery, StatsQuery, type TrainingStats} from '@dryfire/shared';

@Controller()
export class SessionController {
  constructor(private sessions: SessionService) {}

  @Get('sessions')
  list(@UserId() u: string, @ZodQuery(SessionsQuery) query: SessionsQuery): Promise<SessionsPage> {
    return this.sessions.page(u, query);
  }

  @Post('sessions')
  create(@UserId() u: string, @ZodBody(CreateSessionInput) body: CreateSessionInput): Promise<SessionDetail> {
    return this.sessions.create(u, body);
  }

  @Get('sessions/:id')
  get(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string): Promise<SessionDetail> {
    return this.sessions.detail(u, id);
  }

  @Delete('sessions/:id')
  async remove(@UserId() u: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.sessions.remove(u, id);
    return {ok: true};
  }

  @Delete('sessions/:id/shots/:index')
  removeShot(
    @UserId() u: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('index', new ParseIntPipe({exceptionFactory: () => new NotFoundException('Shot not found')})) index: number,
  ): Promise<SessionDetail> {
    if (index < 0) throw new NotFoundException('Shot not found');
    return this.sessions.removeShot(u, id, index);
  }

  @Get('stats')
  stats(@UserId() u: string, @ZodQuery(StatsQuery) query: StatsQuery): Promise<TrainingStats> {
    return this.sessions.stats(u, query.weaponId);
  }
}
