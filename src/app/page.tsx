import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-blue-50 px-6">
      <div className="w-full max-w-md rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-xl">
        <div className="mb-3 text-4xl">🗂️</div>
        <h1 className="text-3xl font-extrabold tracking-tight text-brand-700">Employee Manage</h1>
        <p className="mt-2 text-gray-500">ระบบตารางเวรพนักงาน 21 สาขา — โยกย้าย เช็คขาดคน ค่ารถ และวันหยุดตามกฎหมาย</p>
        <Link
          href="/login"
          className="mt-6 block w-full rounded-xl bg-brand-600 px-6 py-3 text-lg font-bold text-white shadow-md transition-colors hover:bg-brand-700"
        >
          เข้าสู่ระบบ
        </Link>
      </div>
    </main>
  );
}
