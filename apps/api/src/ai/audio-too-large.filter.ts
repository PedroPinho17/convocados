import {
  Catch,
  PayloadTooLargeException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { TRANSCRIBE_TOO_LARGE_MESSAGE } from './ai.service.js';

/**
 * O multer recusa ficheiros acima do limite com "File too large" (inglês).
 * Aqui troca-se pela mensagem em português, com o mesmo formato de erro do Nest.
 */
@Catch(PayloadTooLargeException)
export class AudioTooLargeFilter implements ExceptionFilter {
  catch(_err: PayloadTooLargeException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(413).json({
      statusCode: 413,
      message: TRANSCRIBE_TOO_LARGE_MESSAGE,
      error: 'Payload Too Large',
    });
  }
}
