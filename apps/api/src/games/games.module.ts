import { Module, forwardRef } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { ParticipationsModule } from '../participations/participations.module.js';
import { PushModule } from '../push/push.module.js';
import { GamesService } from './games.service.js';
import { GamesController } from './games.controller.js';

@Module({
  imports: [
    ParticipationsModule,
    GroupsModule,
    PushModule,
    forwardRef(() => AiModule),
  ],
  providers: [GamesService],
  controllers: [GamesController],
  exports: [GamesService],
})
export class GamesModule {}

