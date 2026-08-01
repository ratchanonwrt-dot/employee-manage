import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const notoThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Employee Manage",
  description: "ระบบตารางเวร โยกย้ายพนักงาน และค่ารถประจำสาขา",
  icons: {
    icon: [{ url: "/favicon-32.png", sizes: "32x32", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Makes "Add to Home Screen" on iOS Safari open without the address bar /
  // browser chrome, like a real app, instead of just a bookmarked tab.
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Employee Manage",
  },
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
  // Lets the app draw behind the iPhone notch/home-indicator area instead of
  // leaving a plain white bar, which is what makes a standalone PWA actually
  // look full-screen rather than like a cropped webpage.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className={notoThai.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
