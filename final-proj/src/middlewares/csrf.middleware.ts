import { doubleCsrf } from 'csrf-csrf';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

const isProduction = env.NODE_ENV === 'production';

const { generateCsrfToken, doubleCsrfProtection, invalidCsrfTokenError } = doubleCsrf({
  getSecret: () => env.CSRF_SECRET,
  getSessionIdentifier: (req) => (req.session.loginID ? req.sessionID : 'anonymous'),
  cookieName: isProduction ? '__Host-pss.csrf' : 'pss.csrf',
  cookieOptions: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
  },
  getCsrfTokenFromRequest: (req) => {
    const headerToken = req.headers['x-csrf-token'];
    if (typeof headerToken === 'string' && headerToken.length > 0) {
      return headerToken;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (body && typeof body._csrf === 'string' && body._csrf.length > 0) {
      return body._csrf;
    }
    return undefined;
  },
});

export function attachCsrfToken(req: Request, res: Response, next: NextFunction): void {
  res.locals.csrfToken = generateCsrfToken(req, res);
  next();
}

export const csrfProtection = doubleCsrfProtection;
export { invalidCsrfTokenError };
