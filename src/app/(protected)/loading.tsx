// Next.js shows this immediately the moment a link is clicked, while the
// destination page's server component is still fetching its data — without
// it, navigating to any server-rendered page (staff, branches, dashboard,
// etc.) shows a frozen screen with zero feedback until the whole page is
// ready. Client-fetch pages (shifts/today/calendar/payroll/...) already show
// their own "กำลังโหลด..." text instantly since the component itself renders
// before its data arrives, so this only needs to cover the gap for pages
// that fetch data server-side before rendering anything at all.
export default function Loading() {
  return (
    <div className="flex items-center justify-center py-24">
      <div className="flex flex-col items-center gap-3">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-200 border-t-brand-600" />
        <p className="text-sm font-medium text-gray-400">กำลังโหลด...</p>
      </div>
    </div>
  );
}
