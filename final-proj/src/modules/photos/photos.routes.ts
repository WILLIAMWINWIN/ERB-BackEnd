import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware.js';
import { attachCsrfToken, csrfProtection } from '../../middlewares/csrf.middleware.js';
import { uploadMiddleware } from '../../middlewares/upload.middleware.js';
import type { PhotosController } from './photos.controller.js';

export function createPhotosRouter(controller: PhotosController): Router {
  const router = Router();

  // Pages
  router.get('/', requireAuth, attachCsrfToken, controller.renderHome);
  router.get('/fileUpload', requireAuth, attachCsrfToken, controller.renderUploadPage);
  router.post(
    '/fileUpload/different',
    requireAuth,
    uploadMiddleware.fields([
      { name: 'mainFile', maxCount: 1 },
      { name: 'raw1_inputFile', maxCount: 1 },
      { name: 'raw2_inputFile', maxCount: 1 },
    ]),
    csrfProtection,
    attachCsrfToken,
    controller.handleUpload,
  );
  router.get('/photolist', requireAuth, attachCsrfToken, controller.renderAlbumList);
  router.get('/list/photodetail', requireAuth, attachCsrfToken, controller.renderPhotoDetail);

  // Authenticated safe media serving
  router.get('/media/:uid/:filename', requireAuth, controller.serveMedia);

  // RESTful JSON APIs for state-changing actions
  router.post('/api/photos/:id/like', requireAuth, csrfProtection, controller.likePhoto);
  router.delete('/api/photos/:id/like', requireAuth, csrfProtection, controller.unlikePhoto);
  router.delete('/api/photos/:id', requireAuth, csrfProtection, controller.deletePhoto);

  return router;
}
