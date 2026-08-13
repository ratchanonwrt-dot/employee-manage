"use client";

import { Fragment, useState } from "react";
import TransportAdvancePanel from "@/components/TransportAdvancePanel";

export interface PayrollDisplayRow {
  id: string;
  name: string;
  employeeType?: "ROTATING" | "FIXED" | "PART_TIME";
  salary: number;
  monthlyWorkDays?: number;
  rangeWorkDays: number;
  paidCalendarDays?: number;
  leaveDays?: number;
  otDays?: number;
  halfDays: number;
  specialDays?: number;
  basePay: number;
  otPay?: number;
  adjustmentDeduction?: number;
  transportTotal?: number;
  transportActual?: number;
  transportAlreadyAdvanced?: number;
  transportShortfall?: number;
  utilityDeduction?: number;
  utilityBillEntered?: boolean;
  totalPay: number;
}

const typeShort: Record<string, string> = { ROTATING: "1", FIXED: "2", PART_TIME: "PT" };

export default function PayrollResultsTable({
  rows,
  mode,
  canEditTransportAdvance = false,
  onRefresh,
}: {
  rows: PayrollDisplayRow[];
  mode: "branch" | "pt";
  canEditTransportAdvance?: boolean;
  onRefresh?: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const grandTotal = rows.reduce((sum, r) => sum + r.totalPay, 0);
  const colCount = mode === "branch" ? 11 : 6;

  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-3">ชื่อ</th>
            {mode === "branch" && <th className="px-3 py-3">ประเภท</th>}
            <th className="px-3 py-3 text-center">อัตรา</th>
            <th className="px-3 py-3 text-center">{mode === "branch" ? "จ่ายตามวัน (/30)" : "ทำงาน"}</th>
            {mode === "branch" && <th className="px-3 py-3 text-center">OT (วัน)</th>}
            <th className="px-3 py-3 text-right">ค่าแรงพื้นฐาน</th>
            {mode === "branch" && <th className="px-3 py-3 text-right">OT พิเศษ</th>}
            {mode === "branch" && <th className="px-3 py-3 text-right">หัก (ขาด/ลา/สาย/เบิกล่วงหน้า)</th>}
            {mode === "branch" && <th className="px-3 py-3 text-right">ค่ารถ</th>}
            {mode === "branch" && <th className="px-3 py-3 text-right">ค่าน้ำค่าไฟ</th>}
            <th className="bg-brand-50 px-3 py-3 text-right text-brand-700">รวมจ่าย</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={colCount} className="px-4 py-6 text-center text-gray-400">
                ไม่พบพนักงาน
              </td>
            </tr>
          ) : (
            rows.map((r) => {
              const showTransportDetail = mode === "branch" && r.employeeType === "ROTATING";
              const shortfall = r.transportShortfall ?? 0;
              const isExpanded = expandedId === r.id;
              return (
                <Fragment key={r.id}>
                  <tr className="border-t border-gray-100">
                    <td className="px-4 py-2 font-bold text-gray-800">{r.name}</td>
                    {mode === "branch" && (
                      <td className="px-3 py-2">
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600">{typeShort[r.employeeType ?? ""] ?? "-"}</span>
                      </td>
                    )}
                    <td className="px-3 py-2 text-center text-gray-600">
                      {r.salary.toLocaleString()}
                      {r.employeeType === "PART_TIME" || mode === "pt" ? "/วัน" : "/ด."}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-gray-700">
                      {mode === "branch" && r.employeeType !== "PART_TIME" ? (
                        <>
                          {r.paidCalendarDays ?? r.rangeWorkDays}/30
                          <span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-500" title="วันที่เข้างานตามตารางเวรจริง (ข้อมูลอ้างอิง ไม่ใช้คิดเงิน)">
                            ตามตาราง {r.rangeWorkDays}/{r.monthlyWorkDays ?? 0}
                          </span>
                        </>
                      ) : (
                        r.rangeWorkDays
                      )}
                      {r.halfDays > 0 && <span className="ml-1 rounded-full bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">½×{r.halfDays}</span>}
                      {(r.specialDays ?? 0) > 0 && (
                        <span className="ml-1 rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700" title="วันที่จ่ายเรทพิเศษ">
                          พิเศษ×{r.specialDays}
                        </span>
                      )}
                      {(r.leaveDays ?? 0) > 0 && (
                        <span className="ml-1 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700" title="จำนวนครั้งที่บันทึกลา">
                          ลา×{r.leaveDays}
                        </span>
                      )}
                    </td>
                    {mode === "branch" && (
                      <td className="px-3 py-2 text-center">
                        {(r.otDays ?? 0) > 0 ? (
                          <span className="rounded-full bg-purple-100 px-2 py-0.5 font-bold text-purple-700">{r.otDays}</span>
                        ) : (
                          <span className="text-gray-300">0</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right font-medium text-gray-700">{r.basePay.toLocaleString()} ฿</td>
                    {mode === "branch" && (
                      <td className="px-3 py-2 text-right font-medium text-purple-700">{(r.otPay ?? 0) > 0 ? `${r.otPay!.toLocaleString()} ฿` : "-"}</td>
                    )}
                    {mode === "branch" && (
                      <td className="px-3 py-2 text-right font-medium">
                        {(r.adjustmentDeduction ?? 0) > 0 ? <span className="text-red-600">-{r.adjustmentDeduction!.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                      </td>
                    )}
                    {mode === "branch" && (
                      <td className="px-3 py-2 text-right">
                        <div className="font-medium text-gray-700">{(r.transportTotal ?? 0) > 0 ? `${r.transportTotal!.toLocaleString()} ฿` : "-"}</div>
                        {showTransportDetail && (
                          <div className="mt-0.5 flex items-center justify-end gap-1">
                            {shortfall > 0 && (
                              <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">ขาด +{shortfall.toLocaleString()}</span>
                            )}
                            <button
                              onClick={() => setExpandedId(isExpanded ? null : r.id)}
                              className="text-[11px] font-bold text-brand-600 underline hover:text-brand-700"
                            >
                              {isExpanded ? "ซ่อน" : "รายละเอียด"}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                    {mode === "branch" && (
                      <td className="px-3 py-2 text-right font-medium">
                        {(r.utilityDeduction ?? 0) > 0 ? <span className="text-red-600">-{r.utilityDeduction!.toLocaleString()} ฿</span> : <span className="text-gray-400">-</span>}
                        {r.utilityBillEntered === false && <span className="ml-1 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">ยังไม่กรอกบิล</span>}
                      </td>
                    )}
                    <td className="bg-brand-50 px-3 py-2 text-right font-extrabold text-brand-700">{r.totalPay.toLocaleString()} ฿</td>
                  </tr>
                  {isExpanded && showTransportDetail && (
                    <tr className="border-t border-gray-100 bg-gray-50">
                      <td colSpan={colCount} className="px-4 py-3">
                        <TransportAdvancePanel
                          employeeId={r.id}
                          canEdit={canEditTransportAdvance}
                          actual={r.transportActual ?? 0}
                          alreadyAdvanced={r.transportAlreadyAdvanced ?? 0}
                          shortfall={shortfall}
                          onRefresh={() => onRefresh?.()}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
        {rows.length > 0 && (
          <tfoot>
            <tr className="border-t-2 border-gray-300 bg-gray-50">
              <td colSpan={colCount - 1} className="px-4 py-3 text-right font-bold text-gray-700">
                รวมทั้งหมด
              </td>
              <td className="bg-brand-100 px-3 py-3 text-right text-lg font-extrabold text-brand-800">{grandTotal.toLocaleString()} ฿</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
