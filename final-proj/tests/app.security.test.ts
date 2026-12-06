import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { LocalStorageService } from '../src/services/storage.service.js';
import { InMemoryPhotosRepository, InMemoryUsersRepository } from './helpers/inMemoryRepos.js';

function extractCsrfToken(html: string): string {
  const match = html.match(/<meta name="csrf-token" content="([^"]+)"/);
  if (!match?.[1]) {
    throw new Error('CSRF token not found in HTML response');
  }
  return match[1];
}

describe('PhotoShareShare Security & Functional Integration Suite', () => {
  let tmpDataDir: string;
  let validPngBuffer: Buffer;
  let usersRepo: InMemoryUsersRepository;
  let photosRepo: InMemoryPhotosRepository;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pss-test-'));
    validPngBuffer = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 30, g: 120, b: 220 } },
    })
      .png()
      .toBuffer();

    usersRepo = new InMemoryUsersRepository();
    photosRepo = new InMemoryPhotosRepository();
    app = createApp({
      usersRepo,
      photosRepo,
      storage: new LocalStorageService(tmpDataDir),
    });
  });

  afterAll(async () => {
    await fs.rm(tmpDataDir, { recursive: true, force: true });
  });

  it('serves /healthz and sets Helmet security headers without x-powered-by', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('rejects unauthenticated access to protected routes and removes insecure legacy /users/delUser', async () => {
    const homeRes = await request(app).get('/');
    expect(homeRes.status).toBe(302);
    expect(homeRes.headers.location).toBe('/login');

    const delLegacy = await request(app).get('/users/delUser?loginID=alice');
    expect(delLegacy.status).toBe(404);

    const apiRes = await request(app)
      .delete('/api/photos/507f1f77bcf86cd799439011')
      .set('Accept', 'application/json');
    expect(apiRes.status).toBe(401);
  });

  it('enforces CSRF protection on login and state-changing endpoints', async () => {
    const res = await request(app)
      .post('/login')
      .type('form')
      .send({ loginID: 'alice', password: 'Password123' });
    expect(res.status).toBe(403);
  });

  it('registers users securely, rejects fake image uploads, and supports full photo lifecycle + IDOR defense', async () => {
    const aliceAgent = request.agent(app);

    // 1. Fetch register page & CSRF token
    const regPage = await aliceAgent.get('/users/addUser');
    expect(regPage.status).toBe(200);
    const regCsrf = extractCsrfToken(regPage.text);

    // 2. Reject spoofed non-image payload disguised as image/png
    const fakeImgRes = await aliceAgent
      .post('/users/addUser')
      .field('_csrf', regCsrf)
      .field('login_id', 'alice_01')
      .field('display_name', 'Alice Photographer')
      .field('password', 'StrongPass123')
      .attach('profile_pic', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(fakeImgRes.status).toBe(400);

    // 3. Register Alice with a real PNG avatar (re-encoded to .webp)
    const regOk = await aliceAgent
      .post('/users/addUser')
      .field('_csrf', regCsrf)
      .field('login_id', 'alice_01')
      .field('display_name', 'Alice Photographer')
      .field('password', 'StrongPass123')
      .attach('profile_pic', validPngBuffer, {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    expect(regOk.status).toBe(302);
    expect(regOk.headers.location).toBe('/login?msg=newdone');

    const aliceRecord = await usersRepo.findByLoginId('alice_01');
    expect(aliceRecord).not.toBeNull();
    expect(aliceRecord?.profile_pic.endsWith('.webp')).toBe(true);
    expect(aliceRecord?.password.startsWith('scrypt$')).toBe(true);

    // 4. Login as Alice
    const loginPage = await aliceAgent.get('/login');
    const loginCsrf = extractCsrfToken(loginPage.text);
    const loginOk = await aliceAgent
      .post('/login')
      .type('form')
      .send({ _csrf: loginCsrf, loginID: 'alice_01', password: 'StrongPass123' });
    expect(loginOk.status).toBe(302);
    expect(loginOk.headers.location).toBe('/');

    // 5. Upload main + raw1 photo
    const uploadPage = await aliceAgent.get('/fileUpload');
    expect(uploadPage.status).toBe(200);
    const uploadCsrf = extractCsrfToken(uploadPage.text);

    const uploadRes = await aliceAgent
      .post('/fileUpload/different')
      .field('_csrf', uploadCsrf)
      .field('main_ISO', '400')
      .field('main_aperture', 'f/2.8')
      .field('main_shutter', '1/500s')
      .field('main_EV', '+0.3')
      .attach('mainFile', validPngBuffer, { filename: 'sunset.png', contentType: 'image/png' })
      .attach('raw1_inputFile', validPngBuffer, { filename: 'raw1.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);

    const alicePhotos = await photosRepo.findAlbumDetails('alice_01');
    expect(alicePhotos).toHaveLength(1);
    const uploadedPhoto = alicePhotos[0]!;
    expect(uploadedPhoto.filename.endsWith('.webp')).toBe(true);
    expect(uploadedPhoto.raw1.filename.endsWith('.webp')).toBe(true);

    // 6. Serve uploaded photo via safe /media endpoint
    const mediaRes = await aliceAgent.get(`/media/alice_01/${uploadedPhoto.filename}`);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers['content-type']).toContain('image/webp');

    // 7. Block path traversal attempts on /media
    const traversalRes = await aliceAgent.get('/media/alice_01/..%2Fpackage.json');
    expect(traversalRes.status).toBe(400);

    // 8. Register & login as Bob to test Like + IDOR protection
    const bobAgent = request.agent(app);
    const bobRegPage = await bobAgent.get('/users/addUser');
    const bobRegCsrf = extractCsrfToken(bobRegPage.text);
    await bobAgent
      .post('/users/addUser')
      .field('_csrf', bobRegCsrf)
      .field('login_id', 'bob_02')
      .field('display_name', 'Bob Viewer')
      .field('password', 'StrongPass456');

    const bobLoginPage = await bobAgent.get('/login');
    const bobLoginCsrf = extractCsrfToken(bobLoginPage.text);
    await bobAgent
      .post('/login')
      .type('form')
      .send({ _csrf: bobLoginCsrf, loginID: 'bob_02', password: 'StrongPass456' });

    const bobHome = await bobAgent.get('/');
    const bobCsrf = extractCsrfToken(bobHome.text);

    // Bob likes and unlikes Alice's photo
    const likeRes = await bobAgent
      .post(`/api/photos/${uploadedPhoto.id}/like`)
      .set('x-csrf-token', bobCsrf)
      .set('Accept', 'application/json');
    expect(likeRes.status).toBe(200);
    expect(likeRes.body).toEqual({ modified: true, likeCount: 1 });

    const unlikeRes = await bobAgent
      .delete(`/api/photos/${uploadedPhoto.id}/like`)
      .set('x-csrf-token', bobCsrf)
      .set('Accept', 'application/json');
    expect(unlikeRes.status).toBe(200);
    expect(unlikeRes.body).toEqual({ modified: true, likeCount: 0 });

    // Bob attempts IDOR: delete Alice's photo -> 403 Forbidden
    const idorDelete = await bobAgent
      .delete(`/api/photos/${uploadedPhoto.id}`)
      .set('x-csrf-token', bobCsrf)
      .set('Accept', 'application/json');
    expect(idorDelete.status).toBe(403);

    // Bob attempts IDOR: edit Alice's profile by injecting login_id -> only updates Bob
    const bobEditPage = await bobAgent.get('/users/editUser');
    const bobEditCsrf = extractCsrfToken(bobEditPage.text);
    await bobAgent
      .post('/users/editUser')
      .field('_csrf', bobEditCsrf)
      .field('login_id', 'alice_01')
      .field('display_name', 'Hacked Name');

    expect((await usersRepo.findByLoginId('alice_01'))?.display_name).toBe('Alice Photographer');
    expect((await usersRepo.findByLoginId('bob_02'))?.display_name).toBe('Hacked Name');

    // 9. Alice deletes her own photo -> 200 OK & files removed from disk
    const aliceHome = await aliceAgent.get('/');
    const aliceCsrf = extractCsrfToken(aliceHome.text);
    const ownerDelete = await aliceAgent
      .delete(`/api/photos/${uploadedPhoto.id}`)
      .set('x-csrf-token', aliceCsrf)
      .set('Accept', 'application/json');
    expect(ownerDelete.status).toBe(200);
    expect(await photosRepo.findById(uploadedPhoto.id)).toBeNull();

    const deletedMedia = await aliceAgent.get(`/media/alice_01/${uploadedPhoto.filename}`);
    expect(deletedMedia.status).toBe(404);

    // 10. Alice deletes her own account via DELETE /users/me -> 200 OK & session destroyed
    const delAccountRes = await aliceAgent
      .delete('/users/me')
      .set('x-csrf-token', aliceCsrf)
      .set('Accept', 'application/json');
    expect(delAccountRes.status).toBe(200);
    expect(delAccountRes.body).toEqual({ deleted: true });
    expect(await usersRepo.findByLoginId('alice_01')).toBeNull();

    const afterDeleteHome = await aliceAgent.get('/');
    expect(afterDeleteHome.status).toBe(302);
    expect(afterDeleteHome.headers.location).toBe('/login');
  });
});
