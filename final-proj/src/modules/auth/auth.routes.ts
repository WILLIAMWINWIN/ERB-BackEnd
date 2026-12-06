import { Router } from 'express';
import { attachCsrfToken, csrfProtection } from '../../middlewares/csrf.middleware.js';
import { createAuthRateLimiter } from '../../middlewares/security.middleware.js';
import type { AuthController } from './auth.controller.js';

export function createAuthRouter(controller: AuthController): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter();

  router.get('/', attachCsrfToken, controller.renderLogin);
  router.post('/', authLimiter, csrfProtection, controller.login);
  router.post('/logout', csrfProtection, controller.logout);

  return router;
}
