import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AI_REMAINING_HEADER } from '@convocados/shared';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import type { Env } from './config.js';
import { CorsIoAdapter } from './realtime/cors-io.adapter.js';
import { applySecurityHeaders } from './security-headers.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // helmet + sem X-Powered-By (ver security-headers.ts).
  applySecurityHeaders(app);
  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy > 0) app.set('trust proxy', trustProxy);

  app.useGlobalPipes(new StandardSchemaValidationPipe());
  const origin = config.get('WEB_ORIGIN', { infer: true });
  app.enableCors({
    origin,
    credentials: true,
    exposedHeaders: [AI_REMAINING_HEADER],
  });
  // Socket.IO com as mesmas origens que o HTTP (lidas aqui, depois de o .env estar carregado).
  app.useWebSocketAdapter(new CorsIoAdapter(app, origin));

  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
}
await bootstrap();
