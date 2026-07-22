import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      name?: string | null;
      email?: string | null;
      image?: string | null;
      accountId?: string;
      role?: "SUPER_ADMIN" | "BRANCH_MANAGER";
      branchId?: string | null;
    };
  }

  interface User {
    role?: "SUPER_ADMIN" | "BRANCH_MANAGER";
    branchId?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accountId?: string;
    role?: "SUPER_ADMIN" | "BRANCH_MANAGER";
    branchId?: string | null;
  }
}
