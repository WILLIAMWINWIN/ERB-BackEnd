import { ObjectId } from 'mongodb';
import type {
  PhotoDetailItem,
  PhotoDocument,
  PhotoListItem,
  PhotosRepository,
} from '../../src/modules/photos/photos.repository.js';
import type {
  PublicUserProfile,
  UserProfile,
  UsersRepository,
} from '../../src/modules/users/users.repository.js';

export class InMemoryUsersRepository implements UsersRepository {
  private readonly users = new Map<string, UserProfile>();

  async findByLoginId(loginId: string): Promise<UserProfile | null> {
    return this.users.get(loginId) ?? null;
  }

  async findAllExcept(loginId: string): Promise<PublicUserProfile[]> {
    return [...this.users.values()]
      .filter((u) => u.login_id !== loginId)
      .sort((a, b) => a.login_id.localeCompare(b.login_id))
      .map((u) => ({
        login_id: u.login_id,
        display_name: u.display_name,
        profile_pic: u.profile_pic,
      }));
  }

  async create(user: UserProfile): Promise<void> {
    this.users.set(user.login_id, { ...user });
  }

  async updateProfile(
    loginId: string,
    update: Partial<Pick<UserProfile, 'display_name' | 'password' | 'profile_pic'>>,
  ): Promise<boolean> {
    const existing = this.users.get(loginId);
    if (!existing) return false;
    this.users.set(loginId, { ...existing, ...update, updatedAt: new Date() });
    return true;
  }

  async deleteByLoginId(loginId: string): Promise<boolean> {
    return this.users.delete(loginId);
  }
}

export class InMemoryPhotosRepository implements PhotosRepository {
  private readonly photos = new Map<string, PhotoDocument & { _id: ObjectId }>();

  async create(photo: Omit<PhotoDocument, '_id'>): Promise<string> {
    const _id = new ObjectId();
    const id = _id.toHexString();
    this.photos.set(id, { ...photo, _id });
    return id;
  }

  async findByAlbum(albumOwnerId: string, viewerLoginId: string): Promise<PhotoListItem[]> {
    return [...this.photos.values()]
      .filter((p) => p.login_id === albumOwnerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((p) => ({
        id: p._id.toHexString(),
        login_id: p.login_id,
        filename: p.filename,
        likeCount: p.likeCount,
        liked: p.likeBy.includes(viewerLoginId),
      }));
  }

  async findAlbumDetails(albumOwnerId: string): Promise<PhotoDetailItem[]> {
    return [...this.photos.values()]
      .filter((p) => p.login_id === albumOwnerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((p) => ({
        id: p._id.toHexString(),
        login_id: p.login_id,
        filename: p.filename,
        ISO: p.ISO,
        aperture: p.aperture,
        shutter: p.shutter,
        EV: p.EV,
        likeCount: p.likeCount,
        raw1: p.raw1,
        raw2: p.raw2,
      }));
  }

  async findByOwnerAndFilename(
    albumOwnerId: string,
    filename: string,
  ): Promise<PhotoDetailItem | null> {
    const list = await this.findAlbumDetails(albumOwnerId);
    return list.find((p) => p.filename === filename) ?? null;
  }

  async findById(id: string): Promise<PhotoDocument | null> {
    return this.photos.get(id) ?? null;
  }

  async like(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const doc = this.photos.get(photoId);
    if (!doc) return { modified: false, likeCount: 0 };
    if (doc.likeBy.includes(viewerLoginId)) {
      return { modified: false, likeCount: doc.likeCount };
    }
    doc.likeBy.push(viewerLoginId);
    doc.likeCount += 1;
    return { modified: true, likeCount: doc.likeCount };
  }

  async unlike(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const doc = this.photos.get(photoId);
    if (!doc) return { modified: false, likeCount: 0 };
    const idx = doc.likeBy.indexOf(viewerLoginId);
    if (idx === -1) {
      return { modified: false, likeCount: doc.likeCount };
    }
    doc.likeBy.splice(idx, 1);
    doc.likeCount -= 1;
    return { modified: true, likeCount: doc.likeCount };
  }

  async deleteOwnedPhoto(photoId: string, ownerLoginId: string): Promise<PhotoDocument | null> {
    const doc = this.photos.get(photoId);
    if (!doc || doc.login_id !== ownerLoginId) return null;
    this.photos.delete(photoId);
    return doc;
  }

  async deleteAllByUser(ownerLoginId: string): Promise<number> {
    let count = 0;
    for (const [id, doc] of this.photos.entries()) {
      if (doc.login_id === ownerLoginId) {
        this.photos.delete(id);
        count += 1;
      }
    }
    return count;
  }
}
