import type { Collection, Db } from 'mongodb';

export interface UserProfile {
  login_id: string;
  display_name: string;
  password: string;
  profile_pic: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicUserProfile {
  login_id: string;
  display_name: string;
  profile_pic: string;
}

export interface UsersRepository {
  findByLoginId(loginId: string): Promise<UserProfile | null>;
  findAllExcept(loginId: string): Promise<PublicUserProfile[]>;
  create(user: UserProfile): Promise<void>;
  updateProfile(
    loginId: string,
    update: Partial<Pick<UserProfile, 'display_name' | 'password' | 'profile_pic'>>,
  ): Promise<boolean>;
  deleteByLoginId(loginId: string): Promise<boolean>;
}

export class MongoUsersRepository implements UsersRepository {
  private readonly col: Collection<UserProfile>;

  constructor(db: Db) {
    this.col = db.collection<UserProfile>('user_profile');
  }

  async findByLoginId(loginId: string): Promise<UserProfile | null> {
    return this.col.findOne({ login_id: loginId });
  }

  async findAllExcept(loginId: string): Promise<PublicUserProfile[]> {
    return this.col
      .find(
        { login_id: { $ne: loginId } },
        { projection: { _id: 0, login_id: 1, display_name: 1, profile_pic: 1 } },
      )
      .sort({ login_id: 1 })
      .toArray();
  }

  async create(user: UserProfile): Promise<void> {
    await this.col.insertOne(user);
  }

  async updateProfile(
    loginId: string,
    update: Partial<Pick<UserProfile, 'display_name' | 'password' | 'profile_pic'>>,
  ): Promise<boolean> {
    const res = await this.col.updateOne(
      { login_id: loginId },
      { $set: { ...update, updatedAt: new Date() } },
    );
    return res.matchedCount > 0;
  }

  async deleteByLoginId(loginId: string): Promise<boolean> {
    const res = await this.col.deleteOne({ login_id: loginId });
    return res.deletedCount > 0;
  }
}
