import fs from 'node:fs/promises';
import http from 'node:http';
import { createApp } from './app.js';
import { closeDB, connectDB } from './config/db.js';
import { env } from './config/env.js';
import { MongoPhotosRepository } from './modules/photos/photos.repository.js';
import { MongoUsersRepository } from './modules/users/users.repository.js';
import { LocalStorageService } from './services/storage.service.js';
import { logger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  await fs.mkdir(env.DATA_DIR_ABS, { recursive: true });
  const db = await connectDB();

  const app = createApp({
    usersRepo: new MongoUsersRepository(db),
    photosRepo: new MongoPhotosRepository(db),
    storage: new LocalStorageService(env.DATA_DIR_ABS),
  });

  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'PhotoShareShare server listening');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async () => {
      try {
        await closeDB();
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error during shutdown');
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
