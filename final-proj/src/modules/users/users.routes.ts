import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware.js';
import { attachCsrfToken, csrfProtection } from '../../middlewares/csrf.middleware.js';
import { createAuthRateLimiter } from '../../middlewares/security.middleware.js';
import { uploadMiddleware } from '../../middlewares/upload.middleware.js';
import type { UsersController } from './users.controller.js';

export function createUsersRouter(controller: UsersController): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter();

  router.get('/addUser', attachCsrfToken, controller.renderRegister);
  router.post(
    '/addUser',
    authLimiter,
    uploadMiddleware.single('profile_pic'),
    csrfProtection,
    attachCsrfToken,
    controller.register,
  );

  router.get('/editUser', requireAuth, attachCsrfToken, controller.renderEditProfile);
  router.post(
    '/editUser',
    requireAuth,
    uploadMiddleware.single('profile_pic'),
    csrfProtection,
    attachCsrfToken,
    controller.updateProfile,
  );

  router.delete('/me', requireAuth, csrfProtection, controller.deleteOwnAccount);

  return router;
}
