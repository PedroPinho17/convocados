import {
  Body,
  Controller,
  HttpCode,
  Post,
  Res,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  AI_REMAINING_HEADER,
  assistantRequestSchema,
  parseGameTextSchema,
  type AssistantReplyDto,
  type AssistantRequestInput,
  type CreateGameDraftAction,
  type ParseGameTextInput,
  type TranscribeResultDto,
  type UserDto,
} from '@convocados/shared';
import type { Express, Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/auth.decorators.js';
import { AiService, TRANSCRIBE_MAX_BYTES } from './ai.service.js';
import { AssistantService } from './assistant.service.js';
import { AssistantTools } from './assistant-tools.js';
import { AudioTooLargeFilter } from './audio-too-large.filter.js';

@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly assistant: AssistantService,
    private readonly tools: AssistantTools,
  ) {}

  /**
   * Áudio → texto (Groq Whisper). Campo multipart "audio".
   * Mesmo throttle do assistente; não regista áudio nem transcrição completa.
   */
  @Post('transcribe')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseFilters(AudioTooLargeFilter)
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: { fileSize: TRANSCRIBE_MAX_BYTES, files: 1 },
    }),
  )
  async transcribe(
    @CurrentUser() user: UserDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TranscribeResultDto> {
    const { text, remainingToday } = await this.ai.transcribe(user.id, {
      buffer: file?.buffer ?? Buffer.alloc(0),
      mimetype: file?.mimetype ?? '',
      originalname: file?.originalname ?? '',
      size: file?.size ?? 0,
    });
    res.setHeader(AI_REMAINING_HEADER, String(remainingToday));
    return { text };
  }

  /**
   * Texto (voz / colar) → rascunho no formato do cartão do assistente.
   * Reutiliza draft_game (sem duplicar lógica). O grupo é verificado antes de
   * gastar quota ou chamar o Groq.
   */
  @Post('parse-game')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async parseGame(
    @CurrentUser() user: UserDto,
    @Body({ schema: parseGameTextSchema }) body: ParseGameTextInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateGameDraftAction> {
    this.ai.assertEnabled();
    const group = body.groupId
      ? await this.tools.memberGroup(user.id, body.groupId)
      : undefined;
    const remainingToday = await this.ai.consumeOrThrow(user.id);

    const action = await this.tools.draftFromText(user.id, {
      text: body.text,
      group,
      strict: true,
    });
    res.setHeader(AI_REMAINING_HEADER, String(remainingToday));
    return action;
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
