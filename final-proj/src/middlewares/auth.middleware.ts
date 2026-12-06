import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../utils/errors.js';

function wantsJson(req: Request): boolean {
  return (
    req.originalUrl.startsWith('/api/') ||
    req.xhr ||
    (req.headers.accept?.includes('application/json') ?? false)
  );
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.session.loginID) {
    next();
    return;
  }

  if (wantsJson(req)) {
    next(new UnauthorizedError('Authentication required'));
    return;
  }

  res.redirect('/login');
}
