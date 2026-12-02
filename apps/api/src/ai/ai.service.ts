import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { ParseGameResultDto, TranscribeResultDto } from '@convocados/shared';
import type { Env } from '../config.js';
import { buildSystemPrompt, isUsable, toDraft } from './ai-draft.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL =
  'https://api.groq.com/openai/v1/audio/transcriptions';
/** Mais do que isto e a pessoa já preferia ter escrito à mão. */
const GROQ_TIMEOUT_MS = 15_000;
const GROQ_TRANSCRIBE_TIMEOUT_MS = 30_000;
const WHISPER_MODEL = 'whisper-large-v3-turbo';

/** Limite alinhado com o free tier Groq Whisper. */
export const TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024;

const TRANSCRIBE_MIME = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'video/webm',
]);

const TRANSCRIBE_EXT = new Set([
  '.webm',
  '.ogg',
  '.mp3',
  '.mp4',
  '.m4a',
  '.wav',
  '.mpeg',
  '.mpga',
]);

export type TranscribeFile = {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
};

/** Dia UTC (AAAA-MM-DD): o limite diário renova à meia-noite UTC. */
const utcDay = (now: Date) => now.toISOString().slice(0, 10);

export type ChatOptions = {
  system: string;
  user: string;
  /** Por defeito true (parse-game). A crónica pode ser texto simples. */
  json?: boolean;
  temperature?: number;
};

export type GroqToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_calls?: GroqToolCall[];
  tool_call_id?: string;
};

export type CompleteOptions = {
  messages: ChatMessage[];
  tools?: unknown[];
  toolChoice?: 'auto' | 'none' | { type: 'function'; function: { name: string } };
  json?: boolean;
  temperature?: number;
};

export type CompleteResult = {
  content: string | null;
  toolCalls?: GroqToolCall[];
};

/**
 * Pedidos à IA (Groq). A IA nunca é obrigatória: sem chave ou se falhar,
 * o resto da app continua a funcionar. A quota diária é partilhada.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly dailyLimit: number;
  private readonly apiKey: string;
  private readonly model: string;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    config: ConfigService<Env, true>,
  ) {
    this.dailyLimit = config.get('AI_DAILY_LIMIT', { infer: true });
    this.apiKey = config.get('GROQ_API_KEY', { infer: true }) ?? '';
    this.model = config.get('GROQ_MODEL', { infer: true });
  }

  get hasApiKey(): boolean {
    return this.apiKey.length > 0;
  }

  get limit(): number {
    return this.dailyLimit;
  }

  async remainingToday(userId: string, now = new Date()): Promise<number> {
    return this.remaining(userId, now);
  }

  /**
   * Gasta 1 da quota. Devolve remainingToday, ou null se já estava no limite (429).
   * Sem chave Groq: não gasta e devolve remaining.
   */
  async tryConsume(
    userId: string,
    now = new Date(),
  ): Promise<{ remainingToday: number } | null> {
    if (!this.apiKey) {
      return { remainingToday: await this.remaining(userId, now) };
    }
    const used = await this.consume(userId, now);
    if (used === null) return null;
    return { remainingToday: this.dailyLimit - used };
  }

  async chat(opts: ChatOptions): Promise<string> {
    const result = await this.complete({
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.user },
      ],
      json: opts.json,
      temperature: opts.temperature,
    });
    if (!result.content) throw new Error('Groq sem conteúdo');
    return result.content;
  }

  /**
   * Pedido bruto ao Groq (OpenAI-compatible), com suporte a tool calling.
   * Não gasta quota — quem chama decide (parseGame / assistant).
   */
  async complete(opts: CompleteOptions): Promise<CompleteResult> {
    if (!this.apiKey) {
      throw new Error('A IA não está ligada neste servidor.');
    }
    const body: Record<string, unknown> = {
      model: this.model,
      temperature: opts.temperature ?? 0,
      messages: opts.messages,
    };
    if (opts.tools?.length) {
      body.tools = opts.tools;
      body.tool_choice = opts.toolChoice ?? 'auto';
    }
    if (opts.json !== false && !opts.tools?.length) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new Error(`Groq respondeu ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: {
        message?: {
          content?: string | null;
          tool_calls?: GroqToolCall[];
        };
      }[];
    };
    const message = data.choices?.[0]?.message;
    if (!message) throw new Error('Groq sem conteúdo');
    return {
      content: message.content ?? null,
      toolCalls: message.tool_calls,
    };
  }

  /**
   * Whisper (Groq): áudio → texto. Não regista o áudio nem a transcrição completa.
   * Valida tipo e tamanho; a duração ~60 s é orientação do cliente.
   */
  async transcribe(
    userId: string,
    file: TranscribeFile,
    now = new Date(),
  ): Promise<TranscribeResultDto> {
    if (!this.apiKey) {
      throw new HttpException(
        'A IA não está ligada neste servidor. Podes criar o jogo no formulário Novo jogo.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    this.assertTranscribeFile(file);

    const quota = await this.tryConsume(userId, now);
    if (quota === null) {
      throw new HttpException(
        `Já usaste os ${this.dailyLimit} pedidos de IA de hoje. Volta amanhã. Podes criar o jogo no formulário Novo jogo.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const form = new FormData();
    const blob = new Blob([new Uint8Array(file.buffer)], {
      type: file.mimetype || 'application/octet-stream',
    });
    const filename =
      file.originalname?.trim() ||
      `audio${extFromMime(file.mimetype) || '.webm'}`;
    form.append('file', blob, filename);
    form.append('model', WHISPER_MODEL);
    form.append('language', 'pt');
    form.append('response_format', 'json');

    try {
      const res = await fetch(GROQ_TRANSCRIBE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(GROQ_TRANSCRIBE_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Groq Whisper respondeu ${res.status}`);
      }
      const data = (await res.json()) as { text?: unknown };
      const text =
        typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        throw new BadRequestException(
          'Não conseguimos ouvir nada. Tenta gravar outra vez.',
        );
      }
      this.logger.log(
        `transcribe user=${userId} bytes=${file.size} chars=${text.length}`,
      );
      return { text };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(
        `transcribe falhou user=${userId} bytes=${file.size}: ${(err as Error).message}`,
      );
      throw new HttpException(
        'A transcrição falhou. Tenta daqui a pouco.',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /** Tipo MIME / extensão e tamanho (máx. 25 MB). */
  assertTranscribeFile(file: TranscribeFile | undefined | null): void {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException(
        'Envia um ficheiro de áudio (campo "audio").',
      );
    }
    if (file.size > TRANSCRIBE_MAX_BYTES) {
      throw new BadRequestException(
        'O áudio é demasiado grande (máximo 25 MB).',
      );
    }
    const mime = (file.mimetype || '').toLowerCase().split(';')[0]!.trim();
    const ext = extname(file.originalname || '').toLowerCase();
    const mimeOk = mime.length > 0 && TRANSCRIBE_MIME.has(mime);
    const extOk = ext.length > 0 && TRANSCRIBE_EXT.has(ext);
    if (!mimeOk && !extOk) {
      throw new BadRequestException(
        'Formato de áudio não suportado. Usa webm, ogg, m4a, mp3 ou wav.',
      );
    }
  }

  async parseGame(
    userId: string,
    message: string,
    now = new Date(),
  ): Promise<ParseGameResultDto> {
    if (!this.apiKey) {
      return {
        ok: false,
        draft: {
          notes: 'A IA não está ligada neste servidor. Preenche o formulário.',
        },
        remainingToday: await this.remaining(userId, now),
      };
    }

    const used = await this.consume(userId, now);
    if (used === null) {
      throw new HttpException(
        `Já usaste os ${this.dailyLimit} pedidos de IA de hoje. Preenche o formulário à mão.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const remainingToday = this.dailyLimit - used;

    try {
      const content = await this.chat({
        system: buildSystemPrompt(now),
        user: message,
        json: true,
      });
      const draft = toDraft(JSON.parse(content) as unknown, now);
      return { ok: isUsable(draft), draft, remainingToday };
    } catch (err) {
      this.logger.warn(`parseGame falhou: ${(err as Error).message}`);
      return {
        ok: false,
        draft: { notes: 'A IA não respondeu. Preenche o formulário à mão.' },
        remainingToday,
      };
    }
  }

  private async remaining(userId: string, now: Date): Promise<number> {
    const rows: { count: number }[] = await this.dataSource.query(
      `SELECT "count" FROM "ai_usage" WHERE "userId" = $1 AND "day" = $2`,
      [userId, utcDay(now)],
    );
    return Math.max(0, this.dailyLimit - (rows[0]?.count ?? 0));
  }

  private async consume(userId: string, now: Date): Promise<number | null> {
    const rows: { count: number }[] = await this.dataSource.query(
      `INSERT INTO "ai_usage" ("userId", "day", "count") VALUES ($1, $2, 1)
       ON CONFLICT ("userId", "day") DO UPDATE SET "count" = "ai_usage"."count" + 1
         WHERE "ai_usage"."count" < $3
       RETURNING "count"`,
      [userId, utcDay(now), this.dailyLimit],
    );
    return rows[0]?.count ?? null;
  }
}

function extname(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i) : '';
}

function extFromMime(mime: string): string | null {
  const base = mime.toLowerCase().split(';')[0]!.trim();
  switch (base) {
    case 'audio/webm':
    case 'video/webm':
      return '.webm';
    case 'audio/ogg':
      return '.ogg';
    case 'audio/mpeg':
    case 'audio/mp3':
      return '.mp3';
    case 'audio/mp4':
    case 'audio/m4a':
    case 'audio/x-m4a':
      return '.m4a';
    case 'audio/wav':
    case 'audio/wave':
    case 'audio/x-wav':
      return '.wav';
    default:
      return null;
  }
}
