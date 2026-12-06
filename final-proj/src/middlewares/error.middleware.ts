import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { invalidCsrfTokenError } from './csrf.middleware.js';

function wantsJson(req: Request): boolean {
  return (
    req.originalUrl.startsWith('/api/') ||
    req.xhr ||
    (req.headers.accept?.includes('application/json') ?? false)
  );
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';

  if (err === invalidCsrfTokenError) {
    statusCode = 403;
    code = 'INVALID_CSRF_TOKEN';
    message = 'Invalid or missing CSRF token';
  } else if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file exceeds the maximum allowed size' : err.message;
  } else if (err instanceof Error) {
    if (env.NODE_ENV !== 'production') {
      message = err.message;
    }
  }

  if (statusCode >= 500) {
    logger.error({ err, method: req.method, url: req.originalUrl }, 'Unhandled server error');
  } else {
    logger.warn({ statusCode, code, method: req.method, url: req.originalUrl }, message);
  }

  if (wantsJson(req)) {
    res.status(statusCode).json({ error: { code, message } });
    return;
  }

  res.status(statusCode).render('error', {
    message,
    error: {
      status: statusCode,
      stack: env.NODE_ENV === 'development' && err instanceof Error ? err.stack : '',
    },
  });
}
