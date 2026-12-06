import type { StorageService } from '../../services/storage.service.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { hashPassword } from '../../utils/password.js';
import type { PhotosRepository } from '../photos/photos.repository.js';
import type { PublicUserProfile, UsersRepository } from './users.repository.js';
import type { RegisterUserInput, UpdateProfileInput } from './users.schema.js';

export class UsersService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly photosRepo: PhotosRepository,
    private readonly storage: StorageService,
  ) {}

  async getPublicProfile(loginId: string): Promise<PublicUserProfile> {
    const user = await this.usersRepo.findByLoginId(loginId);
    if (!user) {
      throw new NotFoundError('User profile not found');
    }
    return {
      login_id: user.login_id,
      display_name: user.display_name,
      profile_pic: user.profile_pic,
    };
  }

  async listOtherUsers(loginId: string): Promise<PublicUserProfile[]> {
    return this.usersRepo.findAllExcept(loginId);
  }

  async register(input: RegisterUserInput, avatarBuffer?: Buffer): Promise<void> {
    const existing = await this.usersRepo.findByLoginId(input.login_id);
    if (existing) {
      throw new ConflictError('User already exists');
    }

    const passwordHash = await hashPassword(input.password);
    let profilePic = '';
    if (avatarBuffer) {
      profilePic = await this.storage.saveImage(input.login_id, avatarBuffer);
    } else {
      await this.storage.ensureUserDir(input.login_id);
    }

    const now = new Date();
    await this.usersRepo.create({
      login_id: input.login_id,
      display_name: input.display_name,
      password: passwordHash,
      profile_pic: profilePic,
      createdAt: now,
      updatedAt: now,
    });
  }

  async updateOwnProfile(
    sessionLoginId: string,
    input: UpdateProfileInput,
    avatarBuffer?: Buffer,
  ): Promise<void> {
    const existing = await this.usersRepo.findByLoginId(sessionLoginId);
    if (!existing) {
      throw new NotFoundError('User profile not found');
    }

    const update: { display_name: string; password?: string; profile_pic?: string } = {
      display_name: input.display_name,
    };

    if (input.password && input.password.length > 0) {
      update.password = await hashPassword(input.password);
    }

    let oldPicToDelete = '';
    if (avatarBuffer) {
      update.profile_pic = await this.storage.saveImage(sessionLoginId, avatarBuffer);
      oldPicToDelete = existing.profile_pic;
    }

    const updated = await this.usersRepo.updateProfile(sessionLoginId, update);
    if (!updated) {
      throw new NotFoundError('Failed to update user profile');
    }

    if (oldPicToDelete) {
      await this.storage.deleteFile(sessionLoginId, oldPicToDelete);
    }
  }

  async deleteOwnAccount(sessionLoginId: string): Promise<boolean> {
    await this.photosRepo.deleteAllByUser(sessionLoginId);
    const deleted = await this.usersRepo.deleteByLoginId(sessionLoginId);
    if (deleted) {
      await this.storage.deleteUserDir(sessionLoginId);
    }
    return deleted;
  }
}
