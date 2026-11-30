import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  assistantRequestSchema,
  parseGameMessageSchema,
  type AssistantReplyDto,
  type AssistantRequestInput,
  type ParseGameMessageInput,
  type ParseGameResultDto,
  type UserDto,
} from '@convocados/shared';
import { CurrentUser } from '../auth/auth.decorators.js';
import { AiService } from './ai.service.js';
import { AssistantService } from './assistant.service.js';

@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly assistant: AssistantService,
  ) {}

  @Post('parse-game')
  @HttpCode(200)
  parseGame(
    @CurrentUser() user: UserDto,
    @Body({ schema: parseGameMessageSchema }) body: ParseGameMessageInput,
  ): Promise<ParseGameResultDto> {
    return this.ai.parseGame(user.id, body.message);
  }

  @Post('assistant')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  ask(
    @CurrentUser() user: UserDto,
    @Body({ schema: assistantRequestSchema }) body: AssistantRequestInput,
  ): Promise<AssistantReplyDto> {
    return this.assistant.ask(user.id, body.messages);
  }
}
