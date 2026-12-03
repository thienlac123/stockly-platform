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

const UNKNOWN_ORG = '00000000-0000-4000-8000-000000000000';

describe('Tenant isolation and RBAC on a real database', () => {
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

  const listMembers = (orgId: string, actor: TestUser) =>
    api()
      .get(`/api/organizations/${orgId}/members`)
      .set('Authorization', bearer(actor));

  const addMember = (
    orgId: string,
    actor: TestUser,
    email: string,
    roleKey: SystemRoleKey,
  ) =>
    api()
      .post(`/api/organizations/${orgId}/members`)
      .set('Authorization', bearer(actor))
      .send({ email, roleKey });

  const joinAs = async (
    orgId: string,
    owner: TestUser,
    email: string,
    role: SystemRoleKey,
  ) => {
    const user = await registerAndLogin(app, email);
    await addMember(orgId, owner, email, role).expect(201);
    return user;
  };

  const memberCount = (organizationId: string) =>
    prisma.organizationMember.count({ where: { organizationId } });

  const membershipKey = (organizationId: string, userId: string) => ({
    organizationId_userId: { organizationId, userId },
  });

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

  describe('US-SEC-02: tenant isolation', () => {
    it('hides another organization from an outsider (list members)', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const outsider = await registerAndLogin(app, 'x@example.com');
      const orgA = await createOrg(ownerA, 'Org A');

      await listMembers(orgA, outsider).expect(404);
    });

    it('does not let an outsider add members to another organization', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const outsider = await registerAndLogin(app, 'x@example.com');
      await registerAndLogin(app, 'target@example.com');
      const orgA = await createOrg(ownerA, 'Org A');

      await addMember(
        orgA,
        outsider,
        'target@example.com',
        'WAREHOUSE_STAFF',
      ).expect(404);
      expect(await memberCount(orgA)).toBe(1);
    });

    it('does not reveal whether an organization exists', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const outsider = await registerAndLogin(app, 'x@example.com');
      const orgA = await createOrg(ownerA, 'Org A');

      const real = await listMembers(orgA, outsider).expect(404);
      const fake = await listMembers(UNKNOWN_ORG, outsider).expect(404);

      const shape = (body: unknown) => {
        const { statusCode, message } = body as {
          statusCode: number;
          message: string;
        };
        return { statusCode, message };
      };
      expect(shape(real.body)).toEqual(shape(fake.body));
    });

    it('returns 404 for a malformed organization id', async () => {
      const user = await registerAndLogin(app, 'a@example.com');
      await listMembers('not-a-uuid', user).expect(404);
    });

    it('stops an owner of one organization from managing another', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      await registerAndLogin(app, 'target@example.com');
      await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');

      await listMembers(orgB, ownerA).expect(404);
      await addMember(
        orgB,
        ownerA,
        'target@example.com',
        'WAREHOUSE_STAFF',
      ).expect(404);
      expect(await memberCount(orgB)).toBe(1);
    });

    it('lists only the organizations the user belongs to', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');

      const idsFor = async (user: TestUser) => {
        const res = await api()
          .get('/api/organizations')
          .set('Authorization', bearer(user))
          .expect(200);
        return (res.body as { id: string }[]).map((o) => o.id);
      };

      expect(await idsFor(ownerA)).toEqual([orgA]);
      expect(await idsFor(ownerB)).toEqual([orgB]);
    });

    it('lists only the members of the requested organization', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');
      await joinAs(orgA, ownerA, 'a-staff@example.com', 'WAREHOUSE_STAFF');
      await joinAs(orgB, ownerB, 'b-staff@example.com', 'WAREHOUSE_STAFF');

      const res = await listMembers(orgA, ownerA).expect(200);
      const emails = (res.body as { user: { email: string } }[])
        .map((m) => m.user.email)
        .sort();
      expect(emails).toEqual(['a-staff@example.com', 'a@example.com']);
    });

    it('does not extend access to other organizations when a user is added to one', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');
      const admin = await joinAs(orgA, ownerA, 'admin@example.com', 'ADMIN');

      await listMembers(orgA, admin).expect(200);
      await listMembers(orgB, admin).expect(404);
    });

    it('rejects an organizationId smuggled into the request body', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      await registerAndLogin(app, 'target@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const orgB = await createOrg(ownerB, 'Org B');

      await api()
        .post(`/api/organizations/${orgA}/members`)
        .set('Authorization', bearer(ownerA))
        .send({
          email: 'target@example.com',
          roleKey: 'WAREHOUSE_STAFF',
          organizationId: orgB,
        })
        .expect(400);
      expect(await memberCount(orgA)).toBe(1);
      expect(await memberCount(orgB)).toBe(1);
    });

    it('removes access immediately when a membership is deleted, even with the same token', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const admin = await joinAs(orgA, ownerA, 'admin@example.com', 'ADMIN');

      await listMembers(orgA, admin).expect(200);
      await prisma.organizationMember.delete({
        where: membershipKey(orgA, admin.userId),
      });
      await listMembers(orgA, admin).expect(404);
    });

    it('treats a disabled membership as no membership', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const admin = await joinAs(orgA, ownerA, 'admin@example.com', 'ADMIN');

      await prisma.organizationMember.update({
        where: membershipKey(orgA, admin.userId),
        data: { status: 'DISABLED' },
      });
      await listMembers(orgA, admin).expect(404);
    });

    it('treats an inactive organization as non-existent', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const orgA = await createOrg(ownerA, 'Org A');

      await prisma.organization.update({
        where: { id: orgA },
        data: { status: 'INACTIVE' },
      });
      await listMembers(orgA, ownerA).expect(404);
    });

    it('applies a role change on the very next request', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const orgA = await createOrg(ownerA, 'Org A');
      const staff = await joinAs(
        orgA,
        ownerA,
        'staff@example.com',
        'WAREHOUSE_STAFF',
      );
      const adminRole = await prisma.role.findUniqueOrThrow({
        where: { systemKey: 'ADMIN' },
      });

      await listMembers(orgA, staff).expect(403);
      await prisma.organizationMember.update({
        where: membershipKey(orgA, staff.userId),
        data: { roleId: adminRole.id },
      });
      await listMembers(orgA, staff).expect(200);
    });

    it('rejects a still-valid token once the user is disabled', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');

      await prisma.user.update({
        where: { id: ownerA.userId },
        data: { status: 'DISABLED' },
      });
      await api()
        .get('/api/organizations')
        .set('Authorization', bearer(ownerA))
        .expect(401);
    });
  });

  describe('US-SEC-01: role-based permissions', () => {
    const matrix: [SystemRoleKey, number, number][] = [
      ['OWNER', 200, 201],
      ['ADMIN', 200, 201],
      ['WAREHOUSE_MANAGER', 403, 403],
      ['WAREHOUSE_STAFF', 403, 403],
    ];

    it.each(matrix)(
      '%s: list members -> %i, add member -> %i',
      async (role, listStatus, addStatus) => {
        const owner = await registerAndLogin(app, 'owner@example.com');
        const orgId = await createOrg(owner, 'Org');
        const actor =
          role === 'OWNER'
            ? owner
            : await joinAs(orgId, owner, 'actor@example.com', role);
        await registerAndLogin(app, 'target@example.com');
        const before = await memberCount(orgId);

        await listMembers(orgId, actor).expect(listStatus);
        await addMember(
          orgId,
          actor,
          'target@example.com',
          'WAREHOUSE_STAFF',
        ).expect(addStatus);

        expect(await memberCount(orgId)).toBe(
          before + (addStatus === 201 ? 1 : 0),
        );
      },
    );

    it('stops an admin from assigning the owner role', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      const admin = await joinAs(orgId, owner, 'admin@example.com', 'ADMIN');
      await registerAndLogin(app, 'target@example.com');
      const before = await memberCount(orgId);

      await addMember(orgId, admin, 'target@example.com', 'OWNER').expect(403);
      expect(await memberCount(orgId)).toBe(before);
    });

    it('lets an owner assign the owner role', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(owner, 'Org');
      await registerAndLogin(app, 'target@example.com');

      const res = await addMember(
        orgId,
        owner,
        'target@example.com',
        'OWNER',
      ).expect(201);
      expect((res.body as { role: string }).role).toBe('OWNER');
    });

    it('requires authentication on the members endpoints', async () => {
      await api().get(`/api/organizations/${UNKNOWN_ORG}/members`).expect(401);
      await api()
        .post(`/api/organizations/${UNKNOWN_ORG}/members`)
        .send({ email: 'a@example.com', roleKey: 'ADMIN' })
        .expect(401);
    });
  });
});
