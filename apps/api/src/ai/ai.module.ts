import { Module, forwardRef } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { GamesModule } from '../games/games.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { ParticipationsModule } from '../participations/participations.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { VenuesModule } from '../venues/venues.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { AssistantService } from './assistant.service.js';
import { AssistantTools } from './assistant-tools.js';

@Module({
  imports: [
    forwardRef(() => GamesModule),
    ParticipationsModule,
    VenuesModule,
    ProfilesModule,
    AttendanceModule,
    GroupsModule,
  ],
  controllers: [AiController],
  providers: [AiService, AssistantService, AssistantTools],
  exports: [AiService],
})
export class AiModule {}
