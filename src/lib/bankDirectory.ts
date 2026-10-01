import type { PaymentChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME, PAYMENT_CHANNEL_LABEL } from "@/lib/paymentChannel";

/** บัญชีที่ต้องโอนเงินเดือนของพนักงานคนหนึ่งเข้าไปจริง — ไม่ใช่แค่บัญชีในทะเบียนของเขาเอง:
 * คนที่ตั้งช่องทางรับเงินเป็นบัญชีรวม (Floy/Dar/…) เงินต้องเข้าบัญชีเจ้าของช่องทางนั้น, คนที่รับ
 * เงินสดไม่มีบัญชีให้โอน. ทุกหน้าสรุป/ไฟล์ Export ที่ทีมเอาไปทำจ่ายใช้ตัวนี้ตัวเดียว ตัวเลข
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
  paymentChannel?: PaymentChannel;
}

async function channelHolders(channels: Set<PaymentChannel>) {
  const out = new Map<PaymentChannel, { bankName: string | null; bankAccountNumber: string | null; bankAccountName: string | null } | null>();
  for (const channel of channels) {
    const holderName = PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME[channel];
    if (!holderName) {
      out.set(channel, null);
      continue;
    }
    const select = { bankName: true, bankAccountNumber: true, bankAccountName: true } as const;
    const holder =
      (await prisma.employee.findFirst({ where: { name: { contains: holderName } }, select })) ??
      (await prisma.factoryEmployee.findFirst({ where: { name: { contains: holderName } }, select }));
    out.set(channel, holder);
  }
  return out;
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
  const [branch, factory, office] = await Promise.all([
    prisma.employee.findMany({ select: { ...bankSelect, paymentChannel: true } }),
    prisma.factoryEmployee.findMany({ select: { ...bankSelect, paymentChannel: true } }),
    // ออฟฟิสไม่มีช่องทางรับเงินรวม — โอนเข้าบัญชีตัวเองเสมอ
    prisma.officeEmployee.findMany({ select: bankSelect }),
  ]);

  const sharedChannels = new Set<PaymentChannel>();
  for (const e of [...branch, ...factory]) if (e.paymentChannel !== "OWN_ACCOUNT" && e.paymentChannel !== "CASH") sharedChannels.add(e.paymentChannel);
  const holders = await channelHolders(sharedChannels);

  const dir = new Map<string, PayTo>();
  for (const e of [...branch, ...factory]) {
    if (e.paymentChannel === "OWN_ACCOUNT") dir.set(e.id, ownPayTo(e));
    else if (e.paymentChannel === "CASH")
      dir.set(e.id, { bankName: "", bankAccountNumber: "", bankAccountName: "", channelLabel: PAYMENT_CHANNEL_LABEL.CASH, missing: false });
    else {
      const h = holders.get(e.paymentChannel);
      const number = h?.bankAccountNumber?.trim() ?? "";
      dir.set(e.id, {
        bankName: h?.bankName?.trim() ?? "",
        bankAccountNumber: number,
        bankAccountName: h?.bankAccountName?.trim() || PAYMENT_CHANNEL_ACCOUNT_HOLDER_NAME[e.paymentChannel] || "",
        channelLabel: PAYMENT_CHANNEL_LABEL[e.paymentChannel],
        missing: number === "",
      });
    }
  }
  for (const e of office) dir.set(e.id, ownPayTo(e));
  return dir;
}

// HR types the bank as a short code ("Kbank", "KTB", "SCB") — fine on screen, but
// whoever makes the transfer reads the Excel file, so show the full Thai name too.
const BANK_NAME_BY_CODE: Record<string, string> = {
  KBANK: "กสิกรไทย",
  KTB: "กรุงไทย",
  SCB: "ไทยพาณิชย์",
  BBL: "กรุงเทพ",
  BAY: "กรุงศรีอยุธยา",
  KRUNGSRI: "กรุงศรีอยุธยา",
  TTB: "ทหารไทยธนชาต",
  GSB: "ออมสิน",
  KKP: "เกียรตินาคินภัทร",
  BAAC: "ธ.ก.ส.",
  UOB: "ยูโอบี",
  CIMB: "ซีไอเอ็มบี ไทย",
  LHB: "แลนด์ แอนด์ เฮ้าส์",
  TISCO: "ทิสโก้",
  GHB: "อาคารสงเคราะห์",
};

/** "กสิกรไทย (KBANK)" for a known code; anything else exactly as typed. */
export function bankLabel(bankName: string | null | undefined): string {
  const raw = (bankName ?? "").trim();
  if (!raw) return "";
  const thai = BANK_NAME_BY_CODE[raw.toUpperCase()];
  return thai ? `${thai} (${raw.toUpperCase()})` : raw;
}

/** ข้อความในช่องเลขบัญชีของไฟล์ Excel — เตือนให้เห็นชัดแทนการปล่อยว่าง */
export function accountCellText(p: PayTo | undefined): string {
  if (!p) return "⚠ ไม่พบข้อมูลพนักงาน";
  if (p.channelLabel === PAYMENT_CHANNEL_LABEL.CASH) return "— เงินสด —";
  return p.missing ? "⚠ ยังไม่มีเลขบัญชี" : p.bankAccountNumber;
}
