import { Module } from '@nestjs/common';
import {
  GroupInvitesController,
  GroupsController,
} from './groups.controller.js';
import { BestSlotService } from './best-slot.service.js';
import { GroupsService } from './groups.service.js';

@Module({
  controllers: [GroupsController, GroupInvitesController],
  providers: [GroupsService, BestSlotService],
  exports: [GroupsService, BestSlotService],
})
export class GroupsModule {}
