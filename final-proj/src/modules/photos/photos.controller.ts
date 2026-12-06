import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import type { StorageService } from '../../services/storage.service.js';
import { UnauthorizedError } from '../../utils/errors.js';
import type { UsersService } from '../users/users.service.js';
import {
  albumQuerySchema,
  photoDetailQuerySchema,
  photoIdParamSchema,
  uploadPhotoMetadataSchema,
} from './photos.schema.js';
import type { PhotosService, UploadedPhotoFiles } from './photos.service.js';

export class PhotosController {
  constructor(
    private readonly photosService: PhotosService,
    private readonly usersService: UsersService,
    private readonly storage: StorageService,
  ) {}

  renderHome = async (req: Request, res: Response): Promise<void> => {
    const loginId = req.session.loginID;
    if (!loginId) throw new UnauthorizedError();

    const [profile, others] = await Promise.all([
      this.usersService.getPublicProfile(loginId),
      this.usersService.listOtherUsers(loginId),
    ]);

    res.render('albumlist', {
      profile,
      others,
    });
  };

  renderUploadPage = (_req: Request, res: Response): void => {
    res.render('fileUpload', {
      uploadResult: '',
      uploadedPreviewUrl: '',
      maxSizeBytes: env.MAX_FILE_SIZE_BYTES,
    });
  };

  handleUpload = async (req: Request, res: Response): Promise<void> => {
    const loginId = req.session.loginID;
    if (!loginId) throw new UnauthorizedError();

    const meta = uploadPhotoMetadataSchema.parse(req.body);
    const files = (req.files ?? {}) as UploadedPhotoFiles;

    const uploaded = await this.photosService.uploadPhotoSet(loginId, files, meta);

    const parts = [`Main photo uploaded (${uploaded.mainFilename})`];
    if (uploaded.raw1Filename) parts.push(`Raw 1 uploaded (${uploaded.raw1Filename})`);
    if (uploaded.raw2Filename) parts.push(`Raw 2 uploaded (${uploaded.raw2Filename})`);

    res.status(201).render('fileUpload', {
      uploadResult: parts.join(' ; '),
      uploadedPreviewUrl: `/media/${encodeURIComponent(loginId)}/${encodeURIComponent(uploaded.mainFilename)}`,
      maxSizeBytes: env.MAX_FILE_SIZE_BYTES,
    });
  };

  renderAlbumList = async (req: Request, res: Response): Promise<void> => {
    const viewerLoginId = req.session.loginID;
    if (!viewerLoginId) throw new UnauthorizedError();

    const { albumlist } = albumQuerySchema.parse(req.query);
    const photos = await this.photosService.listAlbum(albumlist, viewerLoginId);

    res.render('photolist', {
      album: albumlist,
      photos,
    });
  };

  renderPhotoDetail = async (req: Request, res: Response): Promise<void> => {
    const viewerLoginId = req.session.loginID;
    if (!viewerLoginId) throw new UnauthorizedError();

    const { albumid, name } = photoDetailQuerySchema.parse(req.query);
    const { current, all } = await this.photosService.getPhotoDetail(albumid, name);

    res.render('phoDetail', {
      currentPhoto: current,
      allPhotos: all,
      isOwner: viewerLoginId === current.login_id,
    });
  };

  likePhoto = async (req: Request, res: Response): Promise<void> => {
    const viewerLoginId = req.session.loginID;
    if (!viewerLoginId) throw new UnauthorizedError();

    const { id } = photoIdParamSchema.parse(req.params);
    const result = await this.photosService.likePhoto(id, viewerLoginId);
    res.status(200).json(result);
  };

  unlikePhoto = async (req: Request, res: Response): Promise<void> => {
    const viewerLoginId = req.session.loginID;
    if (!viewerLoginId) throw new UnauthorizedError();

    const { id } = photoIdParamSchema.parse(req.params);
    const result = await this.photosService.unlikePhoto(id, viewerLoginId);
    res.status(200).json(result);
  };

  deletePhoto = async (req: Request, res: Response): Promise<void> => {
    const sessionLoginId = req.session.loginID;
    if (!sessionLoginId) throw new UnauthorizedError();

    const { id } = photoIdParamSchema.parse(req.params);
    await this.photosService.deleteOwnedPhoto(id, sessionLoginId);
    res.status(200).json({ deleted: true });
  };

  serveMedia = (req: Request, res: Response): void => {
    const uid = String(req.params.uid ?? '');
    const filename = String(req.params.filename ?? '');
    const { rootDir, safeFilename } = this.storage.resolveSafeFileLocation(uid, filename);

    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safeFilename, { root: rootDir, dotfiles: 'deny' }, (err) => {
      if (err && !res.headersSent) {
        res.status(404).send('File not found');
      }
    });
  };
}
