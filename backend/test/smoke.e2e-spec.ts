import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createTestContext,
  registerAndLogin,
  resetDatabase,
} from './helpers/test-app';

describe('Smoke: auth and organizations on a real database', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx = await createTestContext();
    app = ctx.app;
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the database as up', async () => {
    await request(app.getHttpServer())
      .get('/api/health/db')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });

  it('rejects unauthenticated access', async () => {
    await request(app.getHttpServer()).get('/api/organizations').expect(401);
  });

  it('stores only an argon2id hash of the password', async () => {
    await registerAndLogin(app, 'a@example.com');
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'a@example.com' },
    });
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('enforces unique emails', async () => {
    await registerAndLogin(app, 'a@example.com');
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: 'A@Example.com',
        password: 'matkhau123',
        fullName: 'Again',
      })
      .expect(409);
  });

  it('lets a new user create an organization and become its owner', async () => {
    const a = await registerAndLogin(app, 'a@example.com');
    const server = app.getHttpServer();

    const created = await request(server)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ name: 'Cửa hàng Minh' })
      .expect(201);
    const org = created.body as { id: string; slug: string; role: string };
    expect(org.slug).toBe('cua-hang-minh');
    expect(org.role).toBe('OWNER');

    const list = await request(server)
      .get('/api/organizations')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .expect(200);
    expect((list.body as { id: string }[]).map((o) => o.id)).toEqual([org.id]);
  });
});
