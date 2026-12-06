import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MongoStore from 'connect-mongo';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import session, { type Store } from 'express-session';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';
import { createGlobalRateLimiter, helmetMiddleware } from './middlewares/security.middleware.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { PhotosController } from './modules/photos/photos.controller.js';
import type { PhotosRepository } from './modules/photos/photos.repository.js';
import { createPhotosRouter } from './modules/photos/photos.routes.js';
import { PhotosService } from './modules/photos/photos.service.js';
import { UsersController } from './modules/users/users.controller.js';
import type { UsersRepository } from './modules/users/users.repository.js';
import { createUsersRouter } from './modules/users/users.routes.js';
import { UsersService } from './modules/users/users.service.js';
import type { StorageService } from './services/storage.service.js';
import { logger } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

export interface AppDependencies {
  usersRepo: UsersRepository;
  photosRepo: PhotosRepository;
  storage: StorageService;
  sessionStore?: Store;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const isProduction = env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  // View engine
  app.set('views', path.join(projectRoot, 'views'));
  app.set('view engine', 'ejs');

  // Security headers & structured request logging
  app.use(helmetMiddleware);
  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }
  app.use(createGlobalRateLimiter());

  // Healthcheck (before session/auth)
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Body & cookie parsers
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  // Static assets
  app.use(
    express.static(path.join(projectRoot, 'public'), {
      dotfiles: 'ignore',
      maxAge: isProduction ? '1d' : 0,
    }),
  );

  // Session store
  const sessionStore =
    deps.sessionStore ??
    (env.NODE_ENV === 'test'
      ? undefined
      : MongoStore.create({
          mongoUrl: env.MONGODB_URI,
          dbName: env.DB_NAME,
          collectionName: 'sessions',
          ttl: 60 * 60 * 24,
        }));

  app.use(
    session({
      name: isProduction ? '__Host-pss.sid' : 'pss.sid',
      secret: env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      store: sessionStore,
      cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24,
      },
    }),
  );

  // Expose safe template locals
  app.use((req, res, next) => {
    res.locals.currentUser = req.session.loginID ?? null;
    res.locals.csrfToken = '';
    next();
  });

  // Wire services & controllers
  const authService = new AuthService(deps.usersRepo);
  const usersService = new UsersService(deps.usersRepo, deps.photosRepo, deps.storage);
  const photosService = new PhotosService(deps.photosRepo, deps.storage);

  const authController = new AuthController(authService);
  const usersController = new UsersController(usersService);
  const photosController = new PhotosController(photosService, usersService, deps.storage);

  // Mount routers
  app.use('/login', createAuthRouter(authController));
  app.use('/users', createUsersRouter(usersController));
  app.use('/', createPhotosRouter(photosController));

  // 404 & centralized error handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
