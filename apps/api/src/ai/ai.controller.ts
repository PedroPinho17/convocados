import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  assistantRequestSchema,
  parseGameTextSchema,
  type AssistantReplyDto,
  type AssistantRequestInput,
  type CreateGameDraftAction,
  type ParseGameTextInput,
  type TranscribeResultDto,
  type UserDto,
} from '@convocados/shared';
import type { Express } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/auth.decorators.js';
import { AiService, TRANSCRIBE_MAX_BYTES } from './ai.service.js';
import { AssistantService } from './assistant.service.js';
import { AssistantTools } from './assistant-tools.js';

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
  @UseInterceptors(
    FileInterceptor('audio', {
      storage: memoryStorage(),
      limits: { fileSize: TRANSCRIBE_MAX_BYTES },
    }),
  )
  transcribe(
    @CurrentUser() user: UserDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<TranscribeResultDto> {
    return this.ai.transcribe(user.id, {
      buffer: file?.buffer ?? Buffer.alloc(0),
      mimetype: file?.mimetype ?? '',
      originalname: file?.originalname ?? '',
      size: file?.size ?? 0,
    });
  }

  /**
   * Texto (voz / colar) → rascunho no formato do cartão do assistente.
   * Reutiliza draft_game (sem duplicar lógica).
   */
  @Post('parse-game')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async parseGame(
    @CurrentUser() user: UserDto,
    @Body({ schema: parseGameTextSchema }) body: ParseGameTextInput,
  ): Promise<CreateGameDraftAction> {
    if (!this.ai.hasApiKey) {
      throw new HttpException(
        'A IA não está ligada neste servidor. Podes criar o jogo no formulário Novo jogo.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const quota = await this.ai.tryConsume(user.id);
    if (quota === null) {
      throw new HttpException(
        `Já usaste os ${this.ai.limit} pedidos de IA de hoje. Volta amanhã. Podes criar o jogo no formulário Novo jogo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return this.tools.draftFromText(user.id, {
      text: body.text,
      groupId: body.groupId,
    });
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
