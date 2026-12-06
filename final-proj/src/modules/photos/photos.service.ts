import type { StorageService } from '../../services/storage.service.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import type {
  PhotoDetailItem,
  PhotoListItem,
  PhotosRepository,
} from './photos.repository.js';
import type { UploadPhotoMetadata } from './photos.schema.js';

export interface UploadedPhotoFiles {
  mainFile?: Express.Multer.File[];
  raw1_inputFile?: Express.Multer.File[];
  raw2_inputFile?: Express.Multer.File[];
}

export class PhotosService {
  constructor(
    private readonly photosRepo: PhotosRepository,
    private readonly storage: StorageService,
  ) {}

  async uploadPhotoSet(
    ownerLoginId: string,
    files: UploadedPhotoFiles,
    meta: UploadPhotoMetadata,
  ): Promise<{ id: string; mainFilename: string; raw1Filename: string; raw2Filename: string }> {
    const mainUpload = files.mainFile?.[0];
    if (!mainUpload) {
      throw new BadRequestError('Main photo file is required');
    }

    const savedFiles: string[] = [];
    try {
      const mainFilename = await this.storage.saveImage(ownerLoginId, mainUpload.buffer);
      savedFiles.push(mainFilename);

      let raw1Filename = '';
      const raw1Upload = files.raw1_inputFile?.[0];
      if (raw1Upload) {
        raw1Filename = await this.storage.saveImage(ownerLoginId, raw1Upload.buffer);
        savedFiles.push(raw1Filename);
      }

      let raw2Filename = '';
      const raw2Upload = files.raw2_inputFile?.[0];
      if (raw2Upload) {
        raw2Filename = await this.storage.saveImage(ownerLoginId, raw2Upload.buffer);
        savedFiles.push(raw2Filename);
      }

      const id = await this.photosRepo.create({
        login_id: ownerLoginId,
        filename: mainFilename,
        ISO: meta.main_ISO,
        aperture: meta.main_aperture,
        shutter: meta.main_shutter,
        EV: meta.main_EV,
        likeCount: 0,
        likeBy: [],
        raw1: {
          filename: raw1Filename,
          ISO: meta.raw1_ISO,
          aperture: meta.raw1_aperture,
          shutter: meta.raw1_shutter,
          EV: meta.raw1_EV,
        },
        raw2: {
          filename: raw2Filename,
          ISO: meta.raw2_ISO,
          aperture: meta.raw2_aperture,
          shutter: meta.raw2_shutter,
          EV: meta.raw2_EV,
        },
        createdAt: new Date(),
      });

      return { id, mainFilename, raw1Filename, raw2Filename };
    } catch (err) {
      // Roll back any written files if a later step fails
      await Promise.allSettled(
        savedFiles.map((f) => this.storage.deleteFile(ownerLoginId, f)),
      );
      throw err;
    }
  }

  async listAlbum(albumOwnerId: string, viewerLoginId: string): Promise<PhotoListItem[]> {
    return this.photosRepo.findByAlbum(albumOwnerId, viewerLoginId);
  }

  async getPhotoDetail(
    albumOwnerId: string,
    filename: string,
  ): Promise<{ current: PhotoDetailItem; all: PhotoDetailItem[] }> {
    const [current, all] = await Promise.all([
      this.photosRepo.findByOwnerAndFilename(albumOwnerId, filename),
      this.photosRepo.findAlbumDetails(albumOwnerId),
    ]);

    if (!current) {
      throw new NotFoundError('Photo not found');
    }

    return { current, all };
  }

  async likePhoto(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const existing = await this.photosRepo.findById(photoId);
    if (!existing) {
      throw new NotFoundError('Photo not found');
    }
    return this.photosRepo.like(photoId, viewerLoginId);
  }

  async unlikePhoto(
    photoId: string,
    viewerLoginId: string,
  ): Promise<{ modified: boolean; likeCount: number }> {
    const existing = await this.photosRepo.findById(photoId);
    if (!existing) {
      throw new NotFoundError('Photo not found');
    }
    return this.photosRepo.unlike(photoId, viewerLoginId);
  }

  async deleteOwnedPhoto(photoId: string, sessionLoginId: string): Promise<void> {
    const existing = await this.photosRepo.findById(photoId);
    if (!existing) {
      throw new NotFoundError('Photo not found');
    }
    if (existing.login_id !== sessionLoginId) {
      throw new ForbiddenError('You can only delete your own photos');
    }

    const deleted = await this.photosRepo.deleteOwnedPhoto(photoId, sessionLoginId);
    if (!deleted) {
      throw new NotFoundError('Photo not found');
    }

    const filesToDelete = [
      deleted.filename,
      deleted.raw1?.filename ?? '',
      deleted.raw2?.filename ?? '',
    ].filter(Boolean);

    await Promise.allSettled(
      filesToDelete.map((file) => this.storage.deleteFile(sessionLoginId, file)),
    );
  }
}
