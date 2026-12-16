import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const origins = (process.env.FLIGHT_CORS_ORIGINS ?? 'http://localhost:5190').split(',').map((s) => s.trim()).filter(Boolean);
  app.enableCors({ origin: origins, allowedHeaders: ['Content-Type', 'x-user-id', 'authorization'], methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] });
  const port = Number(process.env.FLIGHT_PORT ?? 3051);
  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`Flight Simulator backend listening on :${port} (auth mode: ${process.env.FLIGHT_AUTH_MODE ?? 'dev'})`);
}
void bootstrap();
