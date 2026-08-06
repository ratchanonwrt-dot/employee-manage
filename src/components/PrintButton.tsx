"use client";

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="no-print rounded-full bg-brand-600 px-5 py-2 text-sm font-bold text-white hover:bg-brand-700"
    >
      🖨️ พิมพ์ / บันทึกเป็น PDF
    </button>
  );
}
