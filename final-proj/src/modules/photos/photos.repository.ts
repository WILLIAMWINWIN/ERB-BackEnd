import { Collection, Db, ObjectId } from 'mongodb';

export interface RawPhotoMeta {
  filename: string;
  ISO: number;
  aperture: string;
  shutter: string;
  EV: string;
}

export interface PhotoDocument {
  _id?: ObjectId;
  login_id: string;
  filename: string;
  ISO: number;
  aperture: string;
  shutter: string;
  EV: string;
  likeCount: number;
  likeBy: string[];
  raw1: RawPhotoMeta;
  raw2: RawPhotoMeta;
  createdAt: Date;
}

export interface PhotoListItem {
  id: string;
  login_id: string;
  filename: string;
  likeCount: number;
  liked: boolean;
}

export interface PhotoDetailItem {
  id: string;
  login_id: string;
  filename: string;
  ISO: number;
  aperture: string;
  shutter: string;
  EV: string;
  likeCount: number;
  raw1: RawPhotoMeta;
  raw2: RawPhotoMeta;
}

export interface PhotosRepository {
  create(photo: Omit<PhotoDocument, '_id'>): Promise<string>;
  findByAlbum(albumOwnerId: string, viewerLoginId: string): Promise<PhotoListItem[]>;
  findAlbumDetails(albumOwnerId: string): Promise<PhotoDetailItem[]>;
  findByOwnerAndFilename(albumOwnerId: string, filename: string): Promise<PhotoDetailItem | null>;
  findById(id: string): Promise<PhotoDocument | null>;
  like(photoId: string, viewerLoginId: string): Promise<{ modified: boolean; likeCount: number }>;
  unlike(photoId: string, viewerLoginId: string): Promise<{ modified: boolean; likeCount: number }>;
  deleteOwnedPhoto(photoId: string, ownerLoginId: string): Promise<PhotoDocument | null>;
  deleteAllByUser(ownerLoginId: string): Promise<number>;
}

function toDetailItem(doc: PhotoDocument): PhotoDetailItem {
  return {
    id: doc._id ? doc._id.toHexString() : '',
    login_id: doc.login_id,
    filename: doc.filename,
    ISO: doc.ISO,
    aperture: doc.aperture,
    shutter: doc.shutter,
    EV: doc.EV,
    likeCount: doc.likeCount,
    raw1: doc.raw1,
    raw2: doc.raw2,
  };
}

export class MongoPhotosRepository implements PhotosRepository {
  private readonly col: Collection<PhotoDocument>;

  constructor(db: Db) {
    this.col = db.collection<PhotoDocument>('photo_collection');
  }

  async create(photo: Omit<PhotoDocument, '_id'>): Promise<string> {
    const res = await this.col.insertOne(photo);
    return res.insertedId.toHexString();
  }

  async findByAlbum(albumOwnerId: string, viewerLoginId: string): Promise<PhotoListItem[]> {
    const docs = await this.col
      .find({ login_id: albumOwnerId })
      .sort({ createdAt: -1 })
      .toArray();

    return docs.map((doc) => ({
      id: doc._id ? doc._id.toHexString() : '',
      login_id: doc.login_id,
      filename: doc.filename,
      likeCount: doc.likeCount ?? 0,
      liked: Array.isArray(doc.likeBy) && doc.likeBy.includes(viewerLoginId),
    }));
  }

  async findAlbumDetails(albumOwnerId: string): Promise<PhotoDetailItem[]> {
    const docs = await this.col
      .find({ login_id: albumOwnerId })
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map(toDetailItem);
  }

  async findByOwnerAndFilename(
    albumOwnerId: string,
    filename: string,
  ): Promise<PhotoDetailItem | null> {
    const doc = await this.col.findOne({ login_id: albumOwnerId, filename });
    return doc ? toDetailItem(doc) : null;
  }

  async findById(id: string): Promise<PhotoDocument | null> {
    if (!ObjectId.isValid(id)) return null;
    return this.col.findOne({ _id: new ObjectId(id) });
  }

  async like(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const _id = new ObjectId(photoId);
    const updated = await this.col.findOneAndUpdate(
      { _id, likeBy: { $ne: viewerLoginId } },
      { $inc: { likeCount: 1 }, $push: { likeBy: viewerLoginId } },
      { returnDocument: 'after' },
    );
    if (updated) {
      return { modified: true, likeCount: updated.likeCount };
    }
    const existing = await this.col.findOne({ _id }, { projection: { likeCount: 1 } });
    return { modified: false, likeCount: existing?.likeCount ?? 0 };
  }

  async unlike(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const _id = new ObjectId(photoId);
    const updated = await this.col.findOneAndUpdate(
      { _id, likeBy: viewerLoginId },
      { $inc: { likeCount: -1 }, $pull: { likeBy: viewerLoginId } },
      { returnDocument: 'after' },
    );
    if (updated) {
      return { modified: true, likeCount: updated.likeCount };
    }
    const existing = await this.col.findOne({ _id }, { projection: { likeCount: 1 } });
    return { modified: false, likeCount: existing?.likeCount ?? 0 };
  }

  async deleteOwnedPhoto(photoId: string, ownerLoginId: string): Promise<PhotoDocument | null> {
    const _id = new ObjectId(photoId);
    return this.col.findOneAndDelete({ _id, login_id: ownerLoginId });
  }

  async deleteAllByUser(ownerLoginId: string): Promise<number> {
    const res = await this.col.deleteMany({ login_id: ownerLoginId });
    return res.deletedCount;
  }
}
