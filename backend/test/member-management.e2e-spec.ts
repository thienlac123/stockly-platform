import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import type { SystemRoleKey } from '../src/rbac/rbac.constants';
import {
  createTestContext,
  registerAndLogin,
  resetDatabase,
  TestUser,
} from './helpers/test-app';

describe('Member management on a real database (US-ORG-04)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const api = () => request(app.getHttpServer());
  const bearer = (user: TestUser) => `Bearer ${user.accessToken}`;

  const createOrg = async (owner: TestUser, name: string) => {
    const res = await api()
      .post('/api/organizations')
      .set('Authorization', bearer(owner))
      .send({ name })
      .expect(201);
    return (res.body as { id: string }).id;
  };

  const joinAs = async (
    orgId: string,
    owner: TestUser,
    email: string,
    roleKey: SystemRoleKey,
  ) => {
    const user = await registerAndLogin(app, email);
    await api()
      .post(`/api/organizations/${orgId}/members`)
      .set('Authorization', bearer(owner))
      .send({ email, roleKey })
      .expect(201);
    return user;
  };

  const key = (organizationId: string, userId: string) => ({
    organizationId_userId: { organizationId, userId },
  });

  const memberIdOf = async (organizationId: string, userId: string) =>
    (
      await prisma.organizationMember.findUniqueOrThrow({
        where: key(organizationId, userId),
        select: { id: true },
      })
    ).id;

  const roleOf = async (organizationId: string, userId: string) =>
    (
      await prisma.organizationMember.findUniqueOrThrow({
        where: key(organizationId, userId),
        select: { role: { select: { systemKey: true } } },
      })
    ).role.systemKey;

  const ownerCount = (organizationId: string) =>
    prisma.organizationMember.count({
      where: { organizationId, role: { systemKey: 'OWNER' } },
    });

  const changeRole = (
    orgId: string,
    actor: TestUser,
    memberId: string,
    roleKey: string,
  ) =>
    api()
      .patch(`/api/organizations/${orgId}/members/${memberId}`)
      .set('Authorization', bearer(actor))
      .send({ roleKey });

  const removeMember = (orgId: string, actor: TestUser, memberId: string) =>
    api()
      .delete(`/api/organizations/${orgId}/members/${memberId}`)
      .set('Authorization', bearer(actor));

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

  describe('changing a role', () => {
    it('lets an owner change a staff member to manager', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );

      const res = await changeRole(
        orgId,
        owner,
        await memberIdOf(orgId, staff.userId),
        'WAREHOUSE_MANAGER',
      ).expect(200);

      expect((res.body as { role: string }).role).toBe('WAREHOUSE_MANAGER');
      expect(await roleOf(orgId, staff.userId)).toBe('WAREHOUSE_MANAGER');
    });

    it('applies the new permissions on the very next request', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );
      const listAs = () =>
        api()
          .get(`/api/organizations/${orgId}/members`)
          .set('Authorization', bearer(staff));

      await listAs().expect(403);
      await changeRole(
        orgId,
        owner,
        await memberIdOf(orgId, staff.userId),
        'ADMIN',
      ).expect(200);
      await listAs().expect(200);
    });

    it('rejects an unknown role', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );

      await changeRole(
        orgId,
        owner,
        await memberIdOf(orgId, staff.userId),
        'GOD',
      ).expect(400);
    });

    it('stops an admin from assigning the owner role', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'a@example.com', 'ADMIN');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );

      await changeRole(
        orgId,
        admin,
        await memberIdOf(orgId, staff.userId),
        'OWNER',
      ).expect(403);
      expect(await roleOf(orgId, staff.userId)).toBe('WAREHOUSE_STAFF');
    });

    it('stops an admin from demoting an owner', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'a@example.com', 'ADMIN');

      await changeRole(
        orgId,
        admin,
        await memberIdOf(orgId, owner.userId),
        'WAREHOUSE_STAFF',
      ).expect(403);
      expect(await roleOf(orgId, owner.userId)).toBe('OWNER');
    });

    it('refuses to demote the last owner', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');

      await changeRole(
        orgId,
        owner,
        await memberIdOf(orgId, owner.userId),
        'ADMIN',
      ).expect(409);
      expect(await ownerCount(orgId)).toBe(1);
    });

    it('allows demoting an owner while another owner remains, then protects the last one', async () => {
      const owner1 = await registerAndLogin(app, 'o1@example.com');
      const orgId = await createOrg(owner1, 'Org');
      const owner2 = await joinAs(orgId, owner1, 'o2@example.com', 'OWNER');

      await changeRole(
        orgId,
        owner1,
        await memberIdOf(orgId, owner2.userId),
        'ADMIN',
      ).expect(200);
      expect(await ownerCount(orgId)).toBe(1);

      await changeRole(
        orgId,
        owner1,
        await memberIdOf(orgId, owner1.userId),
        'ADMIN',
      ).expect(409);
      expect(await ownerCount(orgId)).toBe(1);
    });

    it.each(['WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF'] as const)(
      'forbids a %s from changing roles',
      async (role) => {
        const owner = await registerAndLogin(app, 'owner@example.com');
        const orgId = await createOrg(owner, 'Org');
        const actor = await joinAs(orgId, owner, 'actor@example.com', role);
        const other = await joinAs(
          orgId,
          owner,
          'other@example.com',
          'WAREHOUSE_STAFF',
        );

        await changeRole(
          orgId,
          actor,
          await memberIdOf(orgId, other.userId),
          'ADMIN',
        ).expect(403);
        expect(await roleOf(orgId, other.userId)).toBe('WAREHOUSE_STAFF');
      },
    );
  });

  describe('removing a member', () => {
    it('lets an admin remove a staff member', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'a@example.com', 'ADMIN');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );

      await removeMember(
        orgId,
        admin,
        await memberIdOf(orgId, staff.userId),
      ).expect(204);
      expect(
        await prisma.organizationMember.count({
          where: { organizationId: orgId, userId: staff.userId },
        }),
      ).toBe(0);
    });

    it('revokes access immediately, keeps the account, and allows re-adding', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'a@example.com', 'ADMIN');
      const listAs = () =>
        api()
          .get(`/api/organizations/${orgId}/members`)
          .set('Authorization', bearer(admin));

      await listAs().expect(200);
      await removeMember(
        orgId,
        owner,
        await memberIdOf(orgId, admin.userId),
      ).expect(204);
      await listAs().expect(404);
      expect(await prisma.user.count({ where: { id: admin.userId } })).toBe(1);

      await api()
        .post(`/api/organizations/${orgId}/members`)
        .set('Authorization', bearer(owner))
        .send({ email: 'a@example.com', roleKey: 'ADMIN' })
        .expect(201);
      await listAs().expect(200);
    });

    it('stops an admin from removing an owner', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'a@example.com', 'ADMIN');

      await removeMember(
        orgId,
        admin,
        await memberIdOf(orgId, owner.userId),
      ).expect(403);
      expect(await ownerCount(orgId)).toBe(1);
    });

    it('refuses to remove the last owner', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');

      await removeMember(
        orgId,
        owner,
        await memberIdOf(orgId, owner.userId),
      ).expect(409);
      expect(await ownerCount(orgId)).toBe(1);
    });

    it('forbids a warehouse staff member from removing anyone', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const staff = await joinAs(
        orgId,
        owner,
        's@example.com',
        'WAREHOUSE_STAFF',
      );
      const other = await joinAs(
        orgId,
        owner,
        'o@example.com',
        'WAREHOUSE_STAFF',
      );

      await removeMember(
        orgId,
        staff,
        await memberIdOf(orgId, other.userId),
      ).expect(403);
    });
  });

  describe('tenant isolation', () => {
    it('does not let an owner touch a member of another organization', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');
      const staffB = await joinAs(
        orgB,
        ownerB,
        'sb@example.com',
        'WAREHOUSE_STAFF',
      );
      const staffBMemberId = await memberIdOf(orgB, staffB.userId);

      // Dùng đường dẫn của tổ chức A nhưng memberId của tổ chức B.
      await changeRole(orgA, ownerA, staffBMemberId, 'ADMIN').expect(404);
      await removeMember(orgA, ownerA, staffBMemberId).expect(404);
      // Dùng thẳng đường dẫn của tổ chức B khi không thuộc tổ chức đó.
      await changeRole(orgB, ownerA, staffBMemberId, 'ADMIN').expect(404);
      await removeMember(orgB, ownerA, staffBMemberId).expect(404);

      expect(await roleOf(orgB, staffB.userId)).toBe('WAREHOUSE_STAFF');
      expect(
        await prisma.organizationMember.count({
          where: { organizationId: orgB },
        }),
      ).toBe(2);
    });

    it('returns 404 for a malformed member id', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');

      await changeRole(orgId, owner, 'abc', 'ADMIN').expect(404);
      await removeMember(orgId, owner, 'abc').expect(404);
    });

    it('requires authentication', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const memberId = await memberIdOf(orgId, owner.userId);

      await api()
        .patch(`/api/organizations/${orgId}/members/${memberId}`)
        .send({ roleKey: 'ADMIN' })
        .expect(401);
      await api()
        .delete(`/api/organizations/${orgId}/members/${memberId}`)
        .expect(401);
    });
  });

  describe('concurrency: an organization never ends up without an owner', () => {
    // Kết quả của request thứ hai phụ thuộc thời điểm guard chạy:
    // - guard chạy trước khi request đầu commit: bị chặn bởi luật "owner cuối cùng" (409)
    // - guard chạy sau: người gọi đã bị hạ quyền hoặc bị gỡ (403 hoặc 404)
    // Mọi kết quả trên đều an toàn. Điều bắt buộc là: đúng một request thành công
    // và tổ chức vẫn còn đúng một owner.

    it('lets only one of two owners demote the other at the same time', async () => {
      const owner1 = await registerAndLogin(app, 'o1@example.com');
      const orgId = await createOrg(owner1, 'Org');
      const owner2 = await joinAs(orgId, owner1, 'o2@example.com', 'OWNER');
      const id1 = await memberIdOf(orgId, owner1.userId);
      const id2 = await memberIdOf(orgId, owner2.userId);

      const [r1, r2] = await Promise.all([
        changeRole(orgId, owner1, id2, 'ADMIN'),
        changeRole(orgId, owner2, id1, 'ADMIN'),
      ]);

      const statuses = [r1.status, r2.status];
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      const rejected = statuses.find((s) => s !== 200);
      expect([403, 409]).toContain(rejected);
      expect(await ownerCount(orgId)).toBe(1);
    });

    it('lets only one of two owners remove the other at the same time', async () => {
      const owner1 = await registerAndLogin(app, 'o1@example.com');
      const orgId = await createOrg(owner1, 'Org');
      const owner2 = await joinAs(orgId, owner1, 'o2@example.com', 'OWNER');
      const id1 = await memberIdOf(orgId, owner1.userId);
      const id2 = await memberIdOf(orgId, owner2.userId);

      const [r1, r2] = await Promise.all([
        removeMember(orgId, owner1, id2),
        removeMember(orgId, owner2, id1),
      ]);

      const statuses = [r1.status, r2.status];
      expect(statuses.filter((s) => s === 204)).toHaveLength(1);
      const rejected = statuses.find((s) => s !== 204);
      expect([404, 409]).toContain(rejected);
      expect(await ownerCount(orgId)).toBe(1);
    });
  });
});
