import { ConsoleLogger, Logger, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_PREFIX } from '@vm-web/shared';
import { AppModule } from './app/app.module';
import { useBodyParsers } from './app/body-parsers';
import { describeErrorWithStack } from './common/logging/describe-error';
import { AppConfig } from './config/app-config.service';

const LOG_LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, bodyParser: false });
  useBodyParsers(app);
  const config = app.get(AppConfig);

  const logLevels = LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(config.get('LOG_LEVEL')) + 1);
  app.useLogger(config.get('LOG_FORMAT') === 'json' ? new ConsoleLogger({ json: true, logLevels }) : logLevels);
  app.setGlobalPrefix(API_PREFIX.replace(/^\//, ''), { exclude: ['health'] });
  app.disable('x-powered-by');
  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);
  app.enableShutdownHooks();

  const host = config.get('HOST');
  const port = config.get('PORT');
  await app.listen(port, host);

  if (process.env['NX_READY_SIGNAL_SOCKET']) {
    try {
      const importWithoutBundling = new Function('s', 'return import(s)') as (
        s: string,
      ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await importWithoutBundling('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      Logger.debug('Nx ready signal not available', 'Bootstrap');
    }
  }
  const build = `${config.get('APP_VERSION')} (${config.get('APP_REVISION')})`;
  Logger.log(`VM-Next ${build} listening on http://${host}:${port}${API_PREFIX}`, 'Bootstrap');
}

function exitWith(error: unknown): void {
  console.error(describeErrorWithStack(error));
  process.exit(1);
}

process.on('uncaughtException', exitWith);
bootstrap().catch(exitWith);
