import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { Env } from '../config.js';
import { AiService, TRANSCRIBE_MAX_BYTES } from './ai.service.js';

function makeAi(apiKey = 'chave') {
  const dataSource = {
    query: vi.fn(async () => [{ count: 1 }]),
  } as unknown as DataSource;
  const config = {
    get: (key: keyof Env) =>
      ({
        AI_DAILY_LIMIT: 10,
        GROQ_API_KEY: apiKey,
        GROQ_MODEL: 'llama-3.3-70b-versatile',
      })[key as string],
  } as unknown as ConfigService<Env, true>;
  return new AiService(dataSource, config);
}

const okFile = {
  buffer: Buffer.from('fake-audio'),
  mimetype: 'audio/webm',
  originalname: 'clip.webm',
  size: 12,
};

describe('AiService.transcribe validation', () => {
  afterEach(() => vi.restoreAllMocks());

  it('recusa sem ficheiro ou buffer vazio', () => {
    const ai = makeAi();
    expect(() => ai.assertTranscribeFile(undefined)).toThrow(BadRequestException);
    expect(() =>
      ai.assertTranscribeFile({
        buffer: Buffer.alloc(0),
        mimetype: 'audio/webm',
        originalname: 'a.webm',
        size: 0,
      }),
    ).toThrow(/áudio/);
  });

  it('recusa tipo MIME e extensão inválidos', () => {
    const ai = makeAi();
    expect(() =>
      ai.assertTranscribeFile({
        buffer: Buffer.from('x'),
        mimetype: 'application/pdf',
        originalname: 'doc.pdf',
        size: 1,
      }),
    ).toThrow(/não suportado/);
  });

  it('aceita extensão válida mesmo com MIME estranho', () => {
    const ai = makeAi();
    expect(() =>
      ai.assertTranscribeFile({
        buffer: Buffer.from('x'),
        mimetype: 'application/octet-stream',
        originalname: 'voz.m4a',
        size: 1,
      }),
    ).not.toThrow();
  });

  it('recusa ficheiros acima de 3 MB (≈ 60 s de voz) com 413', () => {
    expect(TRANSCRIBE_MAX_BYTES).toBe(3 * 1024 * 1024);
    const ai = makeAi();
    expect(() =>
      ai.assertTranscribeFile({
        buffer: Buffer.alloc(10),
        mimetype: 'audio/webm',
        originalname: 'big.webm',
        size: TRANSCRIBE_MAX_BYTES + 1,
      }),
    ).toThrow(PayloadTooLargeException);
  });

  it('sem GROQ_API_KEY: mesma mensagem amigável do assistente', async () => {
    const ai = makeAi('');
    await expect(ai.transcribe('u1', okFile)).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: expect.stringMatching(/IA não está ligada/),
    });
  });

  it('chama Whisper e devolve { text, remainingToday } sem registar a transcrição', async () => {
    const ai = makeAi();
    const logSpy = vi.spyOn(ai['logger'], 'log').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ text: '  Jogo sábado às 21h  ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await ai.transcribe('u1', okFile);

    // A quota simulada devolve count=1 com limite 10.
    expect(result).toEqual({ text: 'Jogo sábado às 21h', remainingToday: 9 });
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`transcribe user=u1 bytes=12 chars=${result.text.length}`),
      ),
    );
    expect(logSpy.mock.calls.flat().join(' ')).not.toMatch(/sábado/);
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('áudio sem fala → BadRequest', async () => {
    const ai = makeAi();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ text: '   ' }), { status: 200 }),
    );
    await expect(ai.transcribe('u1', okFile)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('quota esgotada → 429', async () => {
    const dataSource = {
      query: vi.fn(async () => []),
    } as unknown as DataSource;
    const config = {
      get: (key: keyof Env) =>
        ({
          AI_DAILY_LIMIT: 10,
          GROQ_API_KEY: 'chave',
          GROQ_MODEL: 'm',
        })[key as string],
    } as unknown as ConfigService<Env, true>;
    const ai = new AiService(dataSource, config);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await expect(ai.transcribe('u1', okFile)).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
