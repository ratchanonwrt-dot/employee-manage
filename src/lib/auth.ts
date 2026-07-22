import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      id: "staff-credentials",
      name: "พนักงาน/HR",
      credentials: {
        email: { label: "อีเมล", type: "text" },
        password: { label: "รหัสผ่าน", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const account = await prisma.userAccount.findUnique({ where: { email: credentials.email } });
        if (!account || !account.isActive) return null;

        const valid = await bcrypt.compare(credentials.password, account.passwordHash);
        if (!valid) return null;

        return {
          id: account.id,
          name: account.name,
          email: account.email,
          role: account.role,
          isSuperAdmin: account.isSuperAdmin,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.accountId = user.id;
        token.role = user.role;
        token.isSuperAdmin = user.isSuperAdmin;
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        accountId: token.accountId,
        role: token.role,
        isSuperAdmin: token.isSuperAdmin,
      } as never;
      return session;
    },
  },
};
