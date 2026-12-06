import { z } from 'zod';

export const loginIdSchema = z
  .string()
  .trim()
  .min(3, 'Login ID must be at least 3 characters')
  .max(32, 'Login ID must be at most 32 characters')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Login ID must contain only letters, numbers, underscores, or hyphens');

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required')
  .max(64, 'Display name must be at most 64 characters');

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit');

export const registerUserSchema = z.object({
  login_id: loginIdSchema,
  display_name: displayNameSchema,
  password: strongPasswordSchema,
});

export const updateProfileSchema = z
  .object({
    display_name: displayNameSchema,
    password: z.union([z.literal(''), strongPasswordSchema]).optional(),
    reenter: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.password && val.password.length > 0 && val.password !== val.reenter) {
      ctx.addIssue({
        code: 'custom',
        path: ['reenter'],
        message: 'Passwords do not match',
      });
    }
  });

export type RegisterUserInput = z.infer<typeof registerUserSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
