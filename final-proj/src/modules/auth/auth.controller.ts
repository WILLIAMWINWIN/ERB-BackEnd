import type { Request, Response } from 'express';
import { loginSchema } from './auth.schema.js';
import type { AuthService } from './auth.service.js';

const ALLOWED_MESSAGES = new Set(['invalid', 'newdone', 'loggedout']);

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  renderLogin = (req: Request, res: Response): void => {
    if (req.session.loginID) {
      res.redirect('/');
      return;
    }
    const rawMsg = typeof req.query.msg === 'string' ? req.query.msg : '';
    const msg = ALLOWED_MESSAGES.has(rawMsg) ? rawMsg : '';
    res.render('login', { loginID: '', msg });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.redirect('/login?msg=invalid');
      return;
    }

    const verifiedLoginId = await this.authService.verifyCredentials(
      parsed.data.loginID,
      parsed.data.password,
    );

    if (!verifiedLoginId) {
      res.redirect('/login?msg=invalid');
      return;
    }

    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    req.session.loginID = verifiedLoginId;

    await new Promise<void>((resolve, reject) => {
      req.session.save((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    res.redirect('/');
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    res.clearCookie('pss.sid');
    res.clearCookie('__Host-pss.sid');
    res.redirect('/login?msg=loggedout');
  };
}
