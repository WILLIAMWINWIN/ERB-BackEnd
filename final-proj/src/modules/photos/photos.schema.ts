import { z } from 'zod';
import { loginIdSchema } from '../users/users.schema.js';

const optionalIsoSchema = z
  .union([z.literal(''), z.coerce.number().int().min(0).max(10_000_000)])
  .optional()
  .transform((v) => (typeof v === 'number' ? v : 0));

const optionalShortText = z
  .string()
  .trim()
  .max(32)
  .optional()
  .default('');

export const uploadPhotoMetadataSchema = z.object({
  main_ISO: optionalIsoSchema,
  main_aperture: optionalShortText,
  main_shutter: optionalShortText,
  main_EV: optionalShortText,
  raw1_ISO: optionalIsoSchema,
  raw1_aperture: optionalShortText,
  raw1_shutter: optionalShortText,
  raw1_EV: optionalShortText,
  raw2_ISO: optionalIsoSchema,
  raw2_aperture: optionalShortText,
  raw2_shutter: optionalShortText,
  raw2_EV: optionalShortText,
});

export const albumQuerySchema = z.object({
  albumlist: loginIdSchema,
});

export const photoDetailQuerySchema = z.object({
  albumid: loginIdSchema,
  name: z.string().trim().min(1).max(128),
});

export const photoIdParamSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid photo ID'),
});

export type UploadPhotoMetadata = z.infer<typeof uploadPhotoMetadataSchema>;
