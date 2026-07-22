import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      name?: string | null;
      email?: string | null;
      image?: string | null;
      accountId?: string;
      role?: "MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER";
    };
  }

  interface User {
    role?: "MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER";
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accountId?: string;
    role?: "MASTER" | "MANAGER" | "SUPERVISOR" | "HR" | "OFFICER";
  }
}
