import type { Request, Response } from 'express';
import { ConflictError, UnauthorizedError } from '../../utils/errors.js';
import { registerUserSchema, updateProfileSchema } from './users.schema.js';
import type { UsersService } from './users.service.js';

export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  renderRegister = (_req: Request, res: Response): void => {
    res.render('addUser', {
      login_id: '',
      display_name: '',
      errorMsg: '',
    });
  };

  register = async (req: Request, res: Response): Promise<void> => {
    const parsed = registerUserSchema.safeParse(req.body);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues.map((i) => i.message).join('; ');
      res.status(400).render('addUser', {
        login_id: typeof req.body?.login_id === 'string' ? req.body.login_id : '',
        display_name: typeof req.body?.display_name === 'string' ? req.body.display_name : '',
        errorMsg,
      });
      return;
    }

    try {
      await this.usersService.register(parsed.data, req.file?.buffer);
      res.redirect('/login?msg=newdone');
    } catch (err) {
      if (err instanceof ConflictError) {
        res.status(409).render('addUser', {
          login_id: parsed.data.login_id,
          display_name: parsed.data.display_name,
          errorMsg: 'User already exists!',
        });
        return;
      }
      throw err;
    }
  };

  renderEditProfile = async (req: Request, res: Response): Promise<void> => {
    const loginId = req.session.loginID;
    if (!loginId) throw new UnauthorizedError();

    const profile = await this.usersService.getPublicProfile(loginId);
    res.render('editUser', {
      profile,
      errorMsg: '',
    });
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    const loginId = req.session.loginID;
    if (!loginId) throw new UnauthorizedError();

    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      const profile = await this.usersService.getPublicProfile(loginId);
      res.status(400).render('editUser', {
        profile: {
          ...profile,
          display_name:
            typeof req.body?.display_name === 'string' ? req.body.display_name : profile.display_name,
        },
        errorMsg: parsed.error.issues.map((i) => i.message).join('; '),
      });
      return;
    }

    await this.usersService.updateOwnProfile(loginId, parsed.data, req.file?.buffer);
    res.redirect('/');
  };

  deleteOwnAccount = async (req: Request, res: Response): Promise<void> => {
    const loginId = req.session.loginID;
    if (!loginId) throw new UnauthorizedError();

    const deleted = await this.usersService.deleteOwnAccount(loginId);
    await new Promise<void>((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    res.clearCookie('pss.sid');
    res.clearCookie('__Host-pss.sid');
    res.status(200).json({ deleted });
  };
}
