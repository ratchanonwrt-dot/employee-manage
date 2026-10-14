// Client-safe (no prisma) so screens and Excel exports share one bank wording.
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
