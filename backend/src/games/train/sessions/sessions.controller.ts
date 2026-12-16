import { Body, Controller, Get, Headers, Param, Patch, Post } from '@nestjs/common';
import { GameSessionCheckpoint } from '../../../common/types';
import { CompleteSessionDto, CreateSessionDto, SessionsService } from './sessions.service';

@Controller('api/v1')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post('game-sessions')
  create(@Body() dto: CreateSessionDto) {
    return this.sessionsService.createSession(dto);
  }

  @Patch('game-sessions/:id/checkpoint')
  checkpoint(
    @Param('id') id: string,
    @Body() checkpoint: Omit<GameSessionCheckpoint, 'savedAt'>,
  ) {
    return this.sessionsService.saveCheckpoint(id, checkpoint);
  }

  @Post('game-sessions/:id/complete')
  complete(@Param('id') id: string, @Body() dto: CompleteSessionDto) {
    return this.sessionsService.completeSession(id, dto);
  }

  @Get('users/me/results')
  getMyResults(@Headers('x-user-id') userId?: string) {
    return {
      userId: userId || 'guest',
      results: this.sessionsService.getUserResults(userId || 'guest'),
    };
  }
}
