/** เงินล่วงหน้าเป็นส่วนหนึ่งของยอดหักรวม จึงต้องแยกออกก่อนแสดงอีกคอลัมน์เพื่อไม่ให้ดูเหมือนหักซ้ำ */
export function splitPayrollDeductions(adjustmentDeduction: number, advanceAmount: number) {
  const advance = Math.min(Math.max(0, advanceAmount), Math.max(0, adjustmentDeduction));
  return { advanceAmount: advance, otherDeduction: adjustmentDeduction - advance };
}
