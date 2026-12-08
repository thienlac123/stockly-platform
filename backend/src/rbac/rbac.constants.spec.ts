import {
  PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  SYSTEM_ROLE_DEFINITIONS,
} from './rbac.constants';

describe('RBAC definitions', () => {
  const all = Object.values(PERMISSIONS);

  it('describes every permission', () => {
    expect(Object.keys(PERMISSION_DESCRIPTIONS).sort()).toEqual(
      [...all].sort(),
    );
  });

  it('only grants known permissions, without duplicates', () => {
    for (const def of Object.values(SYSTEM_ROLE_DEFINITIONS)) {
      expect(new Set(def.permissions).size).toBe(def.permissions.length);
      for (const code of def.permissions) {
        expect(all).toContain(code);
      }
    }
  });

  it('gives owner and admin every permission', () => {
    expect(SYSTEM_ROLE_DEFINITIONS.OWNER.permissions).toHaveLength(all.length);
    expect(SYSTEM_ROLE_DEFINITIONS.ADMIN.permissions).toHaveLength(all.length);
  });

  it('keeps warehouse staff away from adjustments, members and audit log', () => {
    const staff = SYSTEM_ROLE_DEFINITIONS.WAREHOUSE_STAFF.permissions;
    expect(staff).not.toContain(PERMISSIONS.ADJUST_STOCK);
    expect(staff).not.toContain(PERMISSIONS.MEMBER_MANAGE);
    expect(staff).not.toContain(PERMISSIONS.AUDIT_LOG_VIEW);
    expect(staff).toContain(PERMISSIONS.RECEIVE_STOCK);
  });

  it('lets only owner, admin and manager adjust stock', () => {
    const allowed = Object.entries(SYSTEM_ROLE_DEFINITIONS)
      .filter(([, def]) => def.permissions.includes(PERMISSIONS.ADJUST_STOCK))
      .map(([key]) => key)
      .sort();
    expect(allowed).toEqual(['ADMIN', 'OWNER', 'WAREHOUSE_MANAGER']);
  });
});
