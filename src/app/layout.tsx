import type { Metadata } from "next";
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
