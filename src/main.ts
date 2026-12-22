import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import compression from 'compression';
import { INSTITUTION_TIME_ZONE } from './business/dates';

async function bootstrap() {
  // El conector de MariaDB interpreta las fechas en la zona local del proceso.
  process.env.TZ = INSTITUTION_TIME_ZONE;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  const allowedOrigins =
    process.env.ORIGINS?.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0) ?? [];

  app.use(compression());
  app.useSecurityHeaders();

  app.enableCsrfProtection({
    trustedOrigins: allowedOrigins,
    exclude: [
      { path: 'api/v1/user/webhook/clerk', method: RequestMethod.POST },
    ],
  });

  app.enableCors({
    origin: allowedOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
    // Para que el front lea el nombre de los archivos que descarga.
    exposedHeaders: ['Content-Disposition'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
