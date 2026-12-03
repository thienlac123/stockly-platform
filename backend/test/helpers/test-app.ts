import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

export const PASSWORD = 'matkhau123';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
}

export async function createTestContext(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);

  // Chốt chặn 2: hỏi chính database đang kết nối.
  const rows = await prisma.$queryRaw<
    { current_database: string }[]
  >`SELECT current_database()`;
  const name = rows[0]?.current_database ?? '';
  if (!name.endsWith('_test')) {
    await app.close();
    throw new Error(
      `Refusing to run on database "${name}": its name must end with "_test".`,
    );
  }

  const seededRoles = await prisma.role.count({
    where: { systemKey: { not: null } },
  });
  if (seededRoles < 4) {
    await app.close();
    throw new Error(
      'System roles are missing in the test database. Run the seed against stockly_test first.',
    );
  }

  return { app, prisma };
}

// Không dùng TRUNCATE ... CASCADE: roles tham chiếu organizations, nên
// CASCADE sẽ xóa luôn vai trò hệ thống và quyền đã seed.
export async function resetDatabase(prisma: PrismaService) {
  await prisma.$transaction([
    prisma.organizationMember.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.role.deleteMany({ where: { organizationId: { not: null } } }),
    prisma.organization.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

export interface TestUser {
  email: string;
  userId: string;
  accessToken: string;
}

export async function registerAndLogin(
  app: INestApplication,
  email: string,
  fullName = 'Test User',
): Promise<TestUser> {
  const server = app.getHttpServer();
  await request(server)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, fullName })
    .expect(201);
  const res = await request(server)
    .post('/api/auth/login')
    .send({ email, password: PASSWORD })
    .expect(200);
  const body = res.body as { accessToken: string; user: { id: string } };
  return { email, userId: body.user.id, accessToken: body.accessToken };
}
