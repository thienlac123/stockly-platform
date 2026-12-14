import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createOrg,
  createTestContext,
  joinOrg,
  registerAndLogin,
  resetDatabase,
  TestUser,
} from './helpers/test-app';

type Resource = 'categories' | 'units';
const RESOURCES: Resource[] = ['categories', 'units'];

const payload = (resource: Resource, name: string) =>
  resource === 'units' ? { name, abbreviation: 'u' } : { name };

describe('Catalog (categories and units) on a real database', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const api = () => request(app.getHttpServer());
  const bearer = (user: TestUser) => `Bearer ${user.accessToken}`;
  const path = (orgId: string, resource: Resource, id?: string) =>
    `/api/organizations/${orgId}/${resource}${id ? `/${id}` : ''}`;

  const create = (
    orgId: string,
    actor: TestUser,
    resource: Resource,
    name: string,
  ) =>
    api()
      .post(path(orgId, resource))
      .set('Authorization', bearer(actor))
      .send(payload(resource, name));

  const createdId = async (
    orgId: string,
    actor: TestUser,
    resource: Resource,
    name: string,
  ) => {
    const res = await create(orgId, actor, resource, name).expect(201);
    return (res.body as { id: string }).id;
  };

  const findName = async (resource: Resource, id: string) => {
    const row =
      resource === 'units'
        ? await prisma.unit.findUnique({
            where: { id },
            select: { name: true },
          })
        : await prisma.category.findUnique({
            where: { id },
            select: { name: true },
          });
    return row?.name ?? null;
  };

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

  describe.each(RESOURCES)('%s: behavior', (resource) => {
    it('creates an item with the cleaned name and keeps its capitalization', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');

      const res = await create(
        orgId,
        owner,
        resource,
        '  Fashion   Style ',
      ).expect(201);
      expect((res.body as { name: string }).name).toBe('Fashion Style');
    });

    it('rejects a duplicate name regardless of case', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');

      await create(orgId, owner, resource, 'Fashion').expect(201);
      await create(orgId, owner, resource, 'fashion').expect(409);
      await create(orgId, owner, resource, ' FASHION ').expect(409);
    });

    it('allows the same name in different organizations', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(app, ownerA, 'Org A');
      const orgB = await createOrg(app, ownerB, 'Org B');

      await create(orgA, ownerA, resource, 'Shared').expect(201);
      await create(orgB, ownerB, resource, 'Shared').expect(201);
    });

    it('rejects an empty name and unknown fields', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');

      await create(orgId, owner, resource, '').expect(400);
      await api()
        .post(path(orgId, resource))
        .set('Authorization', bearer(owner))
        .send({ ...payload(resource, 'X'), organizationId: orgId })
        .expect(400);
    });

    it('renames an item', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');
      const id = await createdId(orgId, owner, resource, 'Old');

      await api()
        .patch(path(orgId, resource, id))
        .set('Authorization', bearer(owner))
        .send({ name: 'New' })
        .expect(200);
      expect(await findName(resource, id)).toBe('New');
    });

    it('rejects renaming to a name that already exists', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');
      await createdId(orgId, owner, resource, 'One');
      const id = await createdId(orgId, owner, resource, 'Two');

      await api()
        .patch(path(orgId, resource, id))
        .set('Authorization', bearer(owner))
        .send({ name: 'ONE' })
        .expect(409);
      expect(await findName(resource, id)).toBe('Two');
    });

    it('deletes an item, then reports it as not found', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');
      const id = await createdId(orgId, owner, resource, 'Temp');

      await api()
        .delete(path(orgId, resource, id))
        .set('Authorization', bearer(owner))
        .expect(204);
      expect(await findName(resource, id)).toBeNull();
      await api()
        .delete(path(orgId, resource, id))
        .set('Authorization', bearer(owner))
        .expect(404);
    });

    it('returns 404 for a malformed id', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');

      await api()
        .patch(path(orgId, resource, 'abc'))
        .set('Authorization', bearer(owner))
        .send({ name: 'X' })
        .expect(404);
      await api()
        .delete(path(orgId, resource, 'abc'))
        .set('Authorization', bearer(owner))
        .expect(404);
    });

    it('requires authentication', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');

      await api().get(path(orgId, resource)).expect(401);
      await api().post(path(orgId, resource)).send({ name: 'X' }).expect(401);
    });
  });

  describe.each(RESOURCES)('%s: tenant isolation', (resource) => {
    it('lists only the items of the requested organization', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(app, ownerA, 'Org A');
      const orgB = await createOrg(app, ownerB, 'Org B');
      await create(orgA, ownerA, resource, 'Only in A').expect(201);
      await create(orgB, ownerB, resource, 'Only in B').expect(201);

      const res = await api()
        .get(path(orgA, resource))
        .set('Authorization', bearer(ownerA))
        .expect(200);
      expect((res.body as { name: string }[]).map((i) => i.name)).toEqual([
        'Only in A',
      ]);
    });

    it('hides the organization from an outsider (read and write)', async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const outsider = await registerAndLogin(app, 'x@example.com');
      const orgA = await createOrg(app, ownerA, 'Org A');
      const id = await createdId(orgA, ownerA, resource, 'Secret');

      await api()
        .get(path(orgA, resource))
        .set('Authorization', bearer(outsider))
        .expect(404);
      await create(orgA, outsider, resource, 'Injected').expect(404);
      await api()
        .patch(path(orgA, resource, id))
        .set('Authorization', bearer(outsider))
        .send({ name: 'Hacked' })
        .expect(404);
      await api()
        .delete(path(orgA, resource, id))
        .set('Authorization', bearer(outsider))
        .expect(404);
      expect(await findName(resource, id)).toBe('Secret');
    });

    it("does not let an owner touch another organization's item through their own organization path", async () => {
      const ownerA = await registerAndLogin(app, 'a@example.com');
      const ownerB = await registerAndLogin(app, 'b@example.com');
      const orgA = await createOrg(app, ownerA, 'Org A');
      const orgB = await createOrg(app, ownerB, 'Org B');
      const idInB = await createdId(orgB, ownerB, resource, 'Belongs to B');

      // ownerA là Owner thật của orgA, nhưng id này thuộc orgB.
      await api()
        .patch(path(orgA, resource, idInB))
        .set('Authorization', bearer(ownerA))
        .send({ name: 'Hacked' })
        .expect(404);
      await api()
        .delete(path(orgA, resource, idInB))
        .set('Authorization', bearer(ownerA))
        .expect(404);

      expect(await findName(resource, idInB)).toBe('Belongs to B');
    });
  });

  describe.each(RESOURCES)('%s: role-based permissions', (resource) => {
    const matrix: [string, number, number][] = [
      ['OWNER', 200, 201],
      ['ADMIN', 200, 201],
      ['WAREHOUSE_MANAGER', 200, 403],
      ['WAREHOUSE_STAFF', 200, 403],
    ];

    it.each(matrix)(
      '%s: read -> %i, write -> %i',
      async (role, readStatus, writeStatus) => {
        const owner = await registerAndLogin(app, 'owner@example.com');
        const orgId = await createOrg(app, owner, 'Org');
        const actor =
          role === 'OWNER'
            ? owner
            : await joinOrg(app, orgId, owner, 'actor@example.com', role);
        const existingId = await createdId(orgId, owner, resource, 'Existing');

        await api()
          .get(path(orgId, resource))
          .set('Authorization', bearer(actor))
          .expect(readStatus);
        await create(orgId, actor, resource, 'New').expect(writeStatus);

        if (writeStatus === 403) {
          await api()
            .patch(path(orgId, resource, existingId))
            .set('Authorization', bearer(actor))
            .send({ name: 'Changed' })
            .expect(403);
          await api()
            .delete(path(orgId, resource, existingId))
            .set('Authorization', bearer(actor))
            .expect(403);
          expect(await findName(resource, existingId)).toBe('Existing');
        }
      },
    );
  });

  describe('units: partial updates', () => {
    it('updates only the abbreviation and rejects an empty update', async () => {
      const owner = await registerAndLogin(app, 'owner@example.com');
      const orgId = await createOrg(app, owner, 'Org');
      const res = await api()
        .post(path(orgId, 'units'))
        .set('Authorization', bearer(owner))
        .send({ name: 'Kilogram', abbreviation: 'kg' })
        .expect(201);
      const id = (res.body as { id: string }).id;

      const updated = await api()
        .patch(path(orgId, 'units', id))
        .set('Authorization', bearer(owner))
        .send({ abbreviation: 'KG' })
        .expect(200);
      expect(updated.body).toEqual(
        expect.objectContaining({ name: 'Kilogram', abbreviation: 'KG' }),
      );

      await api()
        .patch(path(orgId, 'units', id))
        .set('Authorization', bearer(owner))
        .send({})
        .expect(400);
    });
  });
});
