export const ROLES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  MANAGER: "manager",
  STAFF: "staff",
  GUEST: "guest",
});

export const ROLE_LIST = Object.values(ROLES);

export const INTERNAL_ROLES = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.STAFF];