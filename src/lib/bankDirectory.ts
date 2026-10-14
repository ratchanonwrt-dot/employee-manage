import { prisma } from "@/lib/prisma";
import { CASH_LABEL } from "@/lib/paymentChannel";
import { loadPaymentAgents, resolveAgentId, agentIdByLegacyChannel } from "@/lib/paymentAgents";

export { bankLabel } from "@/lib/bankLabel";

/** บัญชีที่ต้องโอนเงินเดือนของพนักงานคนหนึ่งเข้าไปจริง — ไม่ใช่แค่บัญชีในทะเบียนของเขาเอง:
 * คนที่รับเงินผ่านตัวแทนรับเงินโอน (บัญชี Floy/Dar/… หรือที่ HR เพิ่มเอง) เงินต้องเข้าบัญชีของตัวแทน,
 * คนที่รับเงินสดไม่มีบัญชีให้โอน. ทุกหน้าสรุป/ไฟล์ Export ที่ทีมเอาไปทำจ่ายใช้ตัวนี้ตัวเดียว ตัวเลข
 * บัญชีจึงตรงกันทุกที่ (เดิมแต่ละไฟล์ดึงเองและบางไฟล์ไม่มีธนาคาร/ชื่อบัญชีเลย). */
export interface PayTo {
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  // null = โอนเข้าบัญชีตัวเอง; อย่างอื่นคือเหตุผลที่บัญชีไม่ใช่ของเขาเอง ("บัญชี Floy (…)" / "เงินสด")
  channelLabel: string | null;
  missing: boolean; // ควรโอนแต่ไม่มีเลขบัญชีในระบบ
}

interface OwnBank {
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
  name: string;
}

function ownPayTo(e: OwnBank): PayTo {
  const number = e.bankAccountNumber?.trim() ?? "";
  return {
    bankName: e.bankName?.trim() ?? "",
    bankAccountNumber: number,
    bankAccountName: e.bankAccountName?.trim() || e.name,
    channelLabel: null,
    missing: number === "",
  };
}

/** employeeId (สาขา/PT/โรงงาน/ออฟฟิส — cuid ไม่ซ้ำข้ามตาราง) -> บัญชีปลายทางที่ต้องโอน */
export async function loadPayToDirectory(): Promise<Map<string, PayTo>> {
  const bankSelect = { id: true, name: true, bankName: true, bankAccountNumber: true, bankAccountName: true } as const;
  const [branch, factory, office, agents] = await Promise.all([
    prisma.employee.findMany({ select: { ...bankSelect, paymentChannel: true, paymentAgentId: true } }),
    prisma.factoryEmployee.findMany({ select: { ...bankSelect, paymentChannel: true, paymentAgentId: true } }),
    // ออฟฟิสไม่มีช่องทางรับเงินรวม — โอนเข้าบัญชีตัวเองเสมอ
    prisma.officeEmployee.findMany({ select: bankSelect }),
    loadPaymentAgents(),
  ]);
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const byLegacy = agentIdByLegacyChannel(agents);

  const dir = new Map<string, PayTo>();
  for (const e of [...branch, ...factory]) {
    const agentId = resolveAgentId(e, byLegacy);
    if (agentId) {
      const a = agentById.get(agentId);
      dir.set(e.id, {
        bankName: a?.bankName ?? "",
        bankAccountNumber: a?.bankAccountNumber ?? "",
        bankAccountName: a?.bankAccountName ?? "",
        channelLabel: a?.label ?? "ตัวแทนรับเงินโอน (ไม่พบข้อมูล)",
        missing: !a?.bankAccountNumber,
      });
    } else if (e.paymentChannel === "CASH") {
      dir.set(e.id, { bankName: "", bankAccountNumber: "", bankAccountName: "", channelLabel: CASH_LABEL, missing: false });
    } else {
      dir.set(e.id, ownPayTo(e));
    }
  }
  for (const e of office) dir.set(e.id, ownPayTo(e));
  return dir;
}

/** ข้อความในช่องเลขบัญชีของไฟล์ Excel — เตือนให้เห็นชัดแทนการปล่อยว่าง */
export function accountCellText(p: PayTo | undefined): string {
  if (!p) return "⚠ ไม่พบข้อมูลพนักงาน";
  if (p.channelLabel === CASH_LABEL) return "— เงินสด —";
  return p.missing ? "⚠ ยังไม่มีเลขบัญชี" : p.bankAccountNumber;
}
