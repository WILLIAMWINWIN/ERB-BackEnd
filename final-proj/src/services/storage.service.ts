import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { BadRequestError } from '../utils/errors.js';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;
const ALLOWED_MAGIC_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export interface StorageService {
  ensureUserDir(loginId: string): Promise<string>;
  saveImage(loginId: string, buffer: Buffer): Promise<string>;
  deleteFile(loginId: string, filename: string): Promise<void>;
  deleteUserDir(loginId: string): Promise<void>;
  resolveSafeFileLocation(loginId: string, filename: string): { rootDir: string; safeFilename: string };
}

export class LocalStorageService implements StorageService {
  constructor(private readonly baseDataDir: string) {}

  private assertSafeLoginId(loginId: string): string {
    if (!SAFE_ID_REGEX.test(loginId)) {
      throw new BadRequestError('Invalid user identifier');
    }
    return loginId;
  }

  private assertSafeFilename(filename: string): string {
    const base = path.basename(filename);
    if (base !== filename || !SAFE_FILENAME_REGEX.test(base) || base.startsWith('.')) {
      throw new BadRequestError('Invalid filename');
    }
    return base;
  }

  private getSafeUserDir(loginId: string): string {
    const safeId = this.assertSafeLoginId(loginId);
    const resolvedBase = path.resolve(this.baseDataDir);
    const userDir = path.resolve(resolvedBase, safeId);
    if (!userDir.startsWith(resolvedBase + path.sep)) {
      throw new BadRequestError('Invalid storage path');
    }
    return userDir;
  }

  async ensureUserDir(loginId: string): Promise<string> {
    const userDir = this.getSafeUserDir(loginId);
    await fs.mkdir(userDir, { recursive: true });
    return userDir;
  }

  async saveImage(loginId: string, buffer: Buffer): Promise<string> {
    const detected = await fileTypeFromBuffer(buffer);
    if (!detected || !ALLOWED_MAGIC_MIMES.has(detected.mime)) {
      throw new BadRequestError('Invalid image file: magic bytes verification failed');
    }

    const userDir = await this.ensureUserDir(loginId);
    const safeFilename = `${crypto.randomUUID()}.webp`;
    const targetPath = path.join(userDir, safeFilename);

    try {
      await sharp(buffer)
        .rotate()
        .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toFile(targetPath);
    } catch {
      throw new BadRequestError('Corrupted or unsupported image data');
    }

    return safeFilename;
  }

  async deleteFile(loginId: string, filename: string): Promise<void> {
    if (!filename) return;
    try {
      const { rootDir, safeFilename } = this.resolveSafeFileLocation(loginId, filename);
      await fs.unlink(path.join(rootDir, safeFilename));
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  async deleteUserDir(loginId: string): Promise<void> {
    const userDir = this.getSafeUserDir(loginId);
    await fs.rm(userDir, { recursive: true, force: true });
  }

  resolveSafeFileLocation(loginId: string, filename: string): { rootDir: string; safeFilename: string } {
    const rootDir = this.getSafeUserDir(loginId);
    const safeFilename = this.assertSafeFilename(filename);
    return { rootDir, safeFilename };
  }
}
