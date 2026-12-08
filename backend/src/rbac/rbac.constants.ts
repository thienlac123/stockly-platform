export const PERMISSIONS = {
  MEMBER_MANAGE: 'MEMBER_MANAGE',
  PRODUCT_VIEW: 'PRODUCT_VIEW',
  PRODUCT_CREATE: 'PRODUCT_CREATE',
  PRODUCT_UPDATE: 'PRODUCT_UPDATE',
  WAREHOUSE_MANAGE: 'WAREHOUSE_MANAGE',
  INVENTORY_VIEW: 'INVENTORY_VIEW',
  RECEIVE_STOCK: 'RECEIVE_STOCK',
  ISSUE_STOCK: 'ISSUE_STOCK',
  ADJUST_STOCK: 'ADJUST_STOCK',
  AUDIT_LOG_VIEW: 'AUDIT_LOG_VIEW',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_DESCRIPTIONS: Record<PermissionCode, string> = {
  MEMBER_MANAGE: 'Add members, change roles, remove members',
  PRODUCT_VIEW: 'View products, categories and units',
  PRODUCT_CREATE: 'Create products, categories and units',
  PRODUCT_UPDATE: 'Update and archive products',
  WAREHOUSE_MANAGE: 'Create, update and archive warehouses',
  INVENTORY_VIEW: 'View stock levels and transaction history',
  RECEIVE_STOCK: 'Post stock receipts',
  ISSUE_STOCK: 'Post stock issues',
  ADJUST_STOCK: 'Post stock adjustments',
  AUDIT_LOG_VIEW: 'View the audit log',
};

export const SYSTEM_ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  WAREHOUSE_MANAGER: 'WAREHOUSE_MANAGER',
  WAREHOUSE_STAFF: 'WAREHOUSE_STAFF',
} as const;

export type SystemRoleKey = (typeof SYSTEM_ROLES)[keyof typeof SYSTEM_ROLES];

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const SYSTEM_ROLE_DEFINITIONS: Record<
  SystemRoleKey,
  { name: string; description: string; permissions: PermissionCode[] }
> = {
  OWNER: {
    name: 'Owner',
    description: 'Owns the organization and has every permission',
    permissions: ALL_PERMISSIONS,
  },
  ADMIN: {
    name: 'Admin',
    description: 'Manages members, products and warehouses',
    permissions: ALL_PERMISSIONS,
  },
  WAREHOUSE_MANAGER: {
    name: 'Warehouse Manager',
    description: 'Oversees receipts, issues and adjustments',
    permissions: [
      PERMISSIONS.PRODUCT_VIEW,
      PERMISSIONS.WAREHOUSE_MANAGE,
      PERMISSIONS.INVENTORY_VIEW,
      PERMISSIONS.RECEIVE_STOCK,
      PERMISSIONS.ISSUE_STOCK,
      PERMISSIONS.ADJUST_STOCK,
    ],
  },
  WAREHOUSE_STAFF: {
    name: 'Warehouse Staff',
    description: 'Performs receipts and issues',
    permissions: [
      PERMISSIONS.PRODUCT_VIEW,
      PERMISSIONS.INVENTORY_VIEW,
      PERMISSIONS.RECEIVE_STOCK,
      PERMISSIONS.ISSUE_STOCK,
    ],
  },
};
