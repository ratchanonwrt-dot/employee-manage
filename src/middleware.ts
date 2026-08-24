import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl;
    const token = req.nextauth.token;

    if (pathname !== "/login" && pathname !== "/") {
      if (!token) {
        const loginUrl = new URL("/login", req.url);
        loginUrl.searchParams.set("callbackUrl", pathname);
        return NextResponse.redirect(loginUrl);
      }
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: () => true,
    },
  }
);

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/staff/:path*",
    "/branches/:path*",
    "/shifts/:path*",
    "/pt-schedule/:path*",
    "/today/:path*",
    "/attendance/:path*",
    "/adjustments/:path*",
    "/payroll/:path*",
    "/approvals/:path*",
    "/employment-dates/:path*",
    "/accounts/:path*",
    "/permissions/:path*",
    "/factory/:path*",
    "/housing/:path*",
  ],
};
