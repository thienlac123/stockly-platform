import { PrismaClient } from '@prisma/client';
import {
  PERMISSION_DESCRIPTIONS,
  PermissionCode,
  SYSTEM_ROLE_DEFINITIONS,
} from '../src/rbac/rbac.constants';

const prisma = new PrismaClient();

async function main() {
  await prisma.$transaction(async (tx) => {
    const codes = Object.keys(PERMISSION_DESCRIPTIONS) as PermissionCode[];
    for (const code of codes) {
      await tx.permission.upsert({
        where: { code },
        update: { description: PERMISSION_DESCRIPTIONS[code] },
        create: { code, description: PERMISSION_DESCRIPTIONS[code] },
      });
    }

    const permissions = await tx.permission.findMany();
    const idByCode = new Map(permissions.map((p) => [p.code, p.id]));

    for (const [systemKey, def] of Object.entries(SYSTEM_ROLE_DEFINITIONS)) {
      const role = await tx.role.upsert({
        where: { systemKey },
        update: { name: def.name, description: def.description },
        create: { systemKey, name: def.name, description: def.description },
      });

      const wanted = def.permissions.map((code) => {
        const id = idByCode.get(code);
        if (!id) throw new Error(`Permission not found: ${code}`);
        return id;
      });

      // Đồng bộ đúng bộ quyền mong muốn: bỏ quyền thừa, thêm quyền thiếu.
      await tx.rolePermission.deleteMany({
        where: { roleId: role.id, permissionId: { notIn: wanted } },
      });
      await tx.rolePermission.createMany({
        data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })),
        skipDuplicates: true,
      });
    }
  });
}

main()
  .then(() => console.log('Seed completed'))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());