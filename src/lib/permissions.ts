// Single source of truth for every togglable permission in the app — used by
// both the seed script (default values) and the enforcement helpers, so they
// can never drift out of sync. Rank-based meta-capabilities (managing
// UserAccounts, editing this matrix) are NOT here — see rolePermissions.ts.
//
// This module must stay free of server-only imports (prisma, next-auth): it is
// imported by client components. Anything that needs the DB or the session
// belongs in rolePermissions.ts instead.

/** Pure check against an already-loaded permission map — safe to call from
 * client components (which receive the map as a prop from a server layout). */
export function hasPermission(map: Record<string, boolean>, key: string): boolean {
  return map[key] === true; // fail-closed: a missing/unseeded key is never allowed
}

export interface PermissionDef {
  key: string;
  label: string;
  category:
    | "employee"
    | "branch"
    | "schedule"
    | "attendance"
    | "report"
    | "factory"
    | "housing"
    | "payroll"
    | "office";
}

export const CATEGORY_LABEL: Record<PermissionDef["category"], string> = {
  employee: "พนักงาน",
  branch: "สาขา",
  schedule: "ตารางเวร",
  attendance: "เวลาเข้า-ออกงาน",
  report: "รายงาน",
  factory: "โรงงาน",
  housing: "ที่พักพนักงานสาขา",
  payroll: "การจ่ายเงินเดือน",
  office: "พนักงานออฟฟิส",
};

export const PERMISSIONS: PermissionDef[] = [
  // พนักงาน
  { key: "employee.create", label: "เพิ่มพนักงานใหม่", category: "employee" },
  { key: "employee.edit.name", label: "แก้ไขชื่อ", category: "employee" },
  { key: "employee.edit.phone", label: "แก้ไขเบอร์โทร", category: "employee" },
  { key: "employee.edit.idAndAddress", label: "แก้ไขเลขบัตรประชาชน/ที่อยู่", category: "employee" },
  { key: "employee.edit.branch", label: "ย้ายสาขาประจำ", category: "employee" },
  { key: "employee.edit.employeeType", label: "แก้ไขประเภทพนักงาน", category: "employee" },
  { key: "employee.edit.canWorkAlone", label: "แก้ไขสถานะยืนคนเดียวได้", category: "employee" },
  { key: "employee.edit.hasOwnVehicle", label: "แก้ไขสถานะมีรถส่วนตัว", category: "employee" },
  { key: "employee.edit.salary", label: "แก้ไขเงินเดือน/ค่าแรง", category: "employee" },
  { key: "employee.edit.transportPerTrip", label: "แก้ไขค่ารถ/เที่ยว (รายบุคคล)", category: "employee" },
  { key: "employee.edit.minDaysOffPerMonth", label: "แก้ไขวันหยุดขั้นต่ำ/เดือน", category: "employee" },
  { key: "employee.edit.notes", label: "แก้ไขหมายเหตุ", category: "employee" },
  { key: "employee.edit.allowedBranches", label: "แก้ไขสาขาที่ไปได้เพิ่มเติม", category: "employee" },
  { key: "employee.edit.room", label: "ย้ายห้องพัก (หอ)", category: "employee" },
  { key: "employee.edit.bankAccount", label: "แก้ไขบัญชีธนาคารพนักงาน", category: "employee" },
  { key: "employee.edit.paymentChannel", label: "แก้ไขช่องทางการรับเงิน", category: "employee" },
  { key: "employee.edit.status", label: "ลบ/กู้คืนพนักงาน", category: "employee" },
  { key: "employee.edit.employmentDates", label: "แก้ไขวันที่เริ่มงาน/ลาออก (ทำงานไม่เต็มเดือน)", category: "employee" },
  { key: "employee.edit.socialSecurity", label: "แก้ไขยอดหักประกันสังคม", category: "employee" },
  { key: "employee.edit.withholdingTax", label: "แก้ไขสถานะหักภาษี ณ ที่จ่าย 3%", category: "employee" },
  { key: "employee.edit.dailyRate", label: "แก้ไขสถานะ/ยอดรับเงินเป็นวัน (Daily Rate)", category: "employee" },
  { key: "employee.edit.checkInStartTime", label: "แก้ไขเวลาเข้างานรายคน (กรณีเข้าคนละเวลากับคนอื่น)", category: "employee" },

  // สาขา
  { key: "branch.create", label: "เพิ่มสาขาใหม่", category: "branch" },
  { key: "branch.edit.canRotate", label: "แก้ไข เดินทางด้วยรถไฟได้ (พนักงานหอไปได้)", category: "branch" },
  { key: "branch.edit.headcountMon", label: "แก้ไขจำนวนคนที่ต้องการ (จันทร์)", category: "branch" },
  { key: "branch.edit.headcountTue", label: "แก้ไขจำนวนคนที่ต้องการ (อังคาร)", category: "branch" },
  { key: "branch.edit.headcountWed", label: "แก้ไขจำนวนคนที่ต้องการ (พุธ)", category: "branch" },
  { key: "branch.edit.headcountThu", label: "แก้ไขจำนวนคนที่ต้องการ (พฤหัส)", category: "branch" },
  { key: "branch.edit.headcountFri", label: "แก้ไขจำนวนคนที่ต้องการ (ศุกร์)", category: "branch" },
  { key: "branch.edit.headcountSat", label: "แก้ไขจำนวนคนที่ต้องการ (เสาร์)", category: "branch" },
  { key: "branch.edit.headcountSun", label: "แก้ไขจำนวนคนที่ต้องการ (อาทิตย์)", category: "branch" },
  { key: "branch.edit.name", label: "แก้ไขชื่อสาขา", category: "branch" },
  { key: "branch.edit.address", label: "แก้ไขที่อยู่สาขา", category: "branch" },
  { key: "branch.edit.phone", label: "แก้ไขเบอร์โทรสาขา", category: "branch" },
  { key: "branch.edit.status", label: "เปิด/ปิดใช้งานสาขา", category: "branch" },
  { key: "branch.edit.transportPerTrip", label: "แก้ไขค่ารถ/เที่ยว (ของสาขา)", category: "branch" },
  { key: "branch.edit.notes", label: "แก้ไขหมายเหตุสาขา", category: "branch" },
  { key: "branch.edit.checkInTimes", label: "แก้ไขเวลาเปิด-ปิดสาขา (ใช้ตัดสินว่าสาย)", category: "branch" },

  // ตารางเวร
  { key: "shift.edit", label: "แก้ไขตารางเวรประจำสัปดาห์", category: "schedule" },
  { key: "today.override.edit", label: "แก้ไขตารางเฉพาะวัน (Override)", category: "schedule" },

  // เวลาเข้า-ออกงาน
  // Viewing is gated (unlike most of this app, where every role sees
  // everything) because these records include photographs of staff.
  { key: "attendance.view", label: "ดูเวลาเข้า-ออกงาน + รูปเช็คอิน", category: "attendance" },
  { key: "attendance.edit", label: "เพิ่ม/แก้ไขเวลาเข้า-ออกงานย้อนหลัง", category: "attendance" },
  { key: "attendance.device.manage", label: "จัดการอุปกรณ์เช็คอินของสาขา (ยกเลิกเครื่องที่หาย)", category: "attendance" },
  { key: "attendance.adjustment.generate", label: "สร้างรายการหัก ขาด/สาย จากข้อมูลเช็คอิน", category: "attendance" },

  // รายงาน
  { key: "report.payroll.view", label: "ดูรายงานคำนวณเงินเดือน", category: "report" },
  { key: "report.staffDetail.view", label: "ดูสรุปเงินเดือนรายคน", category: "report" },
  { key: "report.monthlySummary.view", label: "ดูสรุปประจำเดือน", category: "report" },
  { key: "report.factoryPayroll.view", label: "ดูรายงานคำนวณเงินเดือนโรงงาน", category: "report" },
  { key: "report.officePayroll.view", label: "ดูรายงานคำนวณเงินเดือนออฟฟิส", category: "report" },
  { key: "report.accountingMonthly.view", label: "ดู/กรอกรายงานภงด.1 + ประกันสังคมรายเดือน", category: "report" },

  // โรงงาน
  { key: "factory.employee.create", label: "เพิ่มพนักงานโรงงานใหม่", category: "factory" },
  { key: "factory.employee.edit.name", label: "แก้ไขชื่อ", category: "factory" },
  { key: "factory.employee.edit.phone", label: "แก้ไขเบอร์โทร", category: "factory" },
  { key: "factory.employee.edit.idAndAddress", label: "แก้ไขเลขบัตรประชาชน/ที่อยู่", category: "factory" },
  { key: "factory.employee.edit.position", label: "แก้ไขตำแหน่งงาน", category: "factory" },
  { key: "factory.employee.edit.salary", label: "แก้ไขเงินเดือน", category: "factory" },
  { key: "factory.employee.edit.otHourlyRate", label: "แก้ไขอัตรา OT/ชั่วโมง", category: "factory" },
  { key: "factory.employee.edit.room", label: "ย้ายห้องพัก", category: "factory" },
  { key: "factory.employee.edit.team", label: "ย้ายทีมงาน", category: "factory" },
  { key: "factory.employee.edit.notes", label: "แก้ไขหมายเหตุ", category: "factory" },
  { key: "factory.employee.edit.paymentChannel", label: "แก้ไขช่องทางการรับเงิน", category: "factory" },
  { key: "factory.employee.edit.bankAccount", label: "แก้ไขบัญชีธนาคารพนักงาน", category: "factory" },
  { key: "factory.employee.edit.status", label: "ลบ/กู้คืนพนักงานโรงงาน", category: "factory" },
  { key: "factory.employee.edit.employmentDates", label: "แก้ไขวันที่เริ่มงาน/ลาออก (ทำงานไม่เต็มเดือน)", category: "factory" },
  { key: "factory.employee.edit.socialSecurity", label: "แก้ไขยอดหักประกันสังคม", category: "factory" },
  { key: "factory.employee.edit.withholdingTax", label: "แก้ไขสถานะหักภาษี ณ ที่จ่าย 3%", category: "factory" },
  { key: "factory.team.create", label: "เพิ่ม/แก้ไขทีมงานโรงงาน", category: "factory" },
  { key: "factory.room.create", label: "เพิ่มห้องพักใหม่", category: "factory" },
  { key: "factory.room.edit.roomNumber", label: "แก้ไขเลขห้อง", category: "factory" },
  { key: "factory.room.edit.location", label: "แก้ไขตำแหน่งห้อง (ในโรงงาน/นอกโรงงาน)", category: "factory" },
  { key: "factory.room.edit.capacity", label: "แก้ไขความจุห้อง", category: "factory" },
  { key: "factory.room.edit.notes", label: "แก้ไขหมายเหตุห้อง", category: "factory" },
  { key: "factory.room.edit.status", label: "เปิด/ปิดใช้งานห้อง", category: "factory" },
  { key: "factory.room.edit.head", label: "กำหนดหัวหน้าห้อง", category: "factory" },
  { key: "factory.room.utilityBill.edit", label: "กรอกบิลค่าน้ำค่าไฟห้อง", category: "factory" },
  { key: "factory.attendance.edit", label: "บันทึกเวลาทำงาน/OT รายวัน", category: "factory" },
  { key: "factory.employee.edit.scannerUserId", label: "ผูกรหัสเครื่องสแกนลายนิ้วมือกับพนักงาน", category: "factory" },
  { key: "factory.employee.edit.shiftTime", label: "แก้ไขเวลาเข้า-ออกกะรายบุคคล", category: "factory" },

  // ที่พักพนักงานสาขา
  { key: "housing.room.create", label: "เพิ่มห้องพักใหม่", category: "housing" },
  { key: "housing.room.edit.roomNumber", label: "แก้ไขเลขห้อง", category: "housing" },
  { key: "housing.room.edit.building", label: "แก้ไขตึก", category: "housing" },
  { key: "housing.room.edit.capacity", label: "แก้ไขความจุห้อง", category: "housing" },
  { key: "housing.room.edit.notes", label: "แก้ไขหมายเหตุห้อง", category: "housing" },
  { key: "housing.room.edit.status", label: "เปิด/ปิดใช้งานห้อง", category: "housing" },
  { key: "housing.room.edit.head", label: "กำหนดหัวหน้าห้อง", category: "housing" },
  { key: "housing.room.utilityBill.edit", label: "กรอกบิลค่าน้ำค่าไฟห้อง", category: "housing" },

  // พนักงานออฟฟิส
  { key: "office.employee.create", label: "เพิ่มพนักงานออฟฟิสใหม่", category: "office" },
  { key: "office.employee.edit.name", label: "แก้ไขชื่อ", category: "office" },
  { key: "office.employee.edit.phone", label: "แก้ไขเบอร์โทร", category: "office" },
  { key: "office.employee.edit.idAndAddress", label: "แก้ไขเลขบัตรประชาชน/ที่อยู่", category: "office" },
  { key: "office.employee.edit.position", label: "แก้ไขตำแหน่งงาน", category: "office" },
  { key: "office.employee.edit.salary", label: "แก้ไขเงินเดือน", category: "office" },
  { key: "office.employee.edit.freelance", label: "แก้ไขสถานะ Freelance (หัก ณ ที่จ่าย 3%)", category: "office" },
  { key: "office.employee.edit.socialSecurity", label: "แก้ไขยอดหักประกันสังคม", category: "office" },
  { key: "office.employee.edit.otherIncome", label: "แก้ไขรายได้อื่นๆ (ค่ารถ/ค่าเดินทาง)", category: "office" },
  { key: "office.employee.edit.notes", label: "แก้ไขหมายเหตุ", category: "office" },
  { key: "office.employee.edit.status", label: "ลบ/กู้คืนพนักงานออฟฟิส", category: "office" },
  { key: "office.employee.edit.bankAccount", label: "แก้ไขบัญชีธนาคารพนักงาน", category: "office" },
  { key: "office.employee.edit.employmentDates", label: "แก้ไขวันที่เริ่มงาน/ลาออก (ทำงานไม่เต็มเดือน)", category: "office" },
  { key: "office.attendance.edit", label: "บันทึก OT/ลา ออฟฟิส", category: "office" },
  { key: "office.tiktok.record", label: "บันทึกยอด live TikTok (ค่าคอม)", category: "office" },
  { key: "office.tiktok.approve", label: "Approve ยอด live TikTok (ยืนยัน live จริงยอดตรง)", category: "office" },

  // การจ่ายเงินเดือน
  { key: "payroll.branchReview.confirm", label: "ยืนยันข้อมูลสาขาสำหรับปิดรอบ", category: "payroll" },
  { key: "payroll.period.close", label: "ปิดรอบจ่ายเงินเดือน + Export (ล็อกยอดถาวร)", category: "payroll" },
  { key: "payroll.period.reopen", label: "ยกเลิกการปิดรอบ (ปลดล็อกยอดที่ปิดไปแล้วเพื่อแก้ไข)", category: "payroll" },
  { key: "payroll.entryApproval.approve", label: "Approve ตารางเข้าเวร/OT/ขาด/ลา/สาย รายรายการ", category: "payroll" },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

// Field -> permission key maps, used by the PATCH routes to filter which
// submitted fields a caller's role is actually allowed to change.
export const EMPLOYEE_FIELD_PERMISSION: Record<string, string> = {
  name: "employee.edit.name",
  phone: "employee.edit.phone",
  nationalId: "employee.edit.idAndAddress",
  address: "employee.edit.idAndAddress",
  branchId: "employee.edit.branch",
  employeeType: "employee.edit.employeeType",
  canWorkAlone: "employee.edit.canWorkAlone",
  hasOwnVehicle: "employee.edit.hasOwnVehicle",
  salary: "employee.edit.salary",
  dailyRate: "employee.edit.dailyRate",
  transportPerTrip: "employee.edit.transportPerTrip",
  minDaysOffPerMonth: "employee.edit.minDaysOffPerMonth",
  notes: "employee.edit.notes",
  allowedBranchIds: "employee.edit.allowedBranches",
  roomId: "employee.edit.room",
  bankName: "employee.edit.bankAccount",
  bankAccountNumber: "employee.edit.bankAccount",
  bankAccountName: "employee.edit.bankAccount",
  paymentChannel: "employee.edit.paymentChannel",
  isActive: "employee.edit.status",
  hireDate: "employee.edit.employmentDates",
  resignDate: "employee.edit.employmentDates",
  socialSecurityEnabled: "employee.edit.socialSecurity",
  socialSecurityAmountPeriod1: "employee.edit.socialSecurity",
  socialSecurityAmountPeriod2: "employee.edit.socialSecurity",
  withholdingTaxEnabled: "employee.edit.withholdingTax",
  checkInStartTimeOverride: "employee.edit.checkInStartTime",
};

export const BRANCH_FIELD_PERMISSION: Record<string, string> = {
  canRotate: "branch.edit.canRotate",
  monRequired: "branch.edit.headcountMon",
  tueRequired: "branch.edit.headcountTue",
  wedRequired: "branch.edit.headcountWed",
  thuRequired: "branch.edit.headcountThu",
  friRequired: "branch.edit.headcountFri",
  satRequired: "branch.edit.headcountSat",
  sunRequired: "branch.edit.headcountSun",
  name: "branch.edit.name",
  address: "branch.edit.address",
  phone: "branch.edit.phone",
  isActive: "branch.edit.status",
  closedFrom: "branch.edit.status",
  opensFrom: "branch.edit.status",
  transportPerTrip: "branch.edit.transportPerTrip",
  notes: "branch.edit.notes",
  openTime: "branch.edit.checkInTimes",
  closeTime: "branch.edit.checkInTimes",
  halfDayStartTime: "branch.edit.checkInTimes",
  ptOpenTime: "branch.edit.checkInTimes",
  checkInEnabled: "branch.edit.checkInTimes",
  checkInLoginId: "branch.edit.checkInTimes",
};

export const FACTORY_EMPLOYEE_FIELD_PERMISSION: Record<string, string> = {
  name: "factory.employee.edit.name",
  phone: "factory.employee.edit.phone",
  nationalId: "factory.employee.edit.idAndAddress",
  address: "factory.employee.edit.idAndAddress",
  position: "factory.employee.edit.position",
  salary: "factory.employee.edit.salary",
  otHourlyRate: "factory.employee.edit.otHourlyRate",
  roomId: "factory.employee.edit.room",
  teamId: "factory.employee.edit.team",
  scannerUserId: "factory.employee.edit.scannerUserId",
  shiftStartTime: "factory.employee.edit.shiftTime",
  shiftEndTime: "factory.employee.edit.shiftTime",
  notes: "factory.employee.edit.notes",
  paymentChannel: "factory.employee.edit.paymentChannel",
  bankName: "factory.employee.edit.bankAccount",
  bankAccountNumber: "factory.employee.edit.bankAccount",
  bankAccountName: "factory.employee.edit.bankAccount",
  isActive: "factory.employee.edit.status",
  hireDate: "factory.employee.edit.employmentDates",
  resignDate: "factory.employee.edit.employmentDates",
  socialSecurityEnabled: "factory.employee.edit.socialSecurity",
  socialSecurityAmountPeriod1: "factory.employee.edit.socialSecurity",
  socialSecurityAmountPeriod2: "factory.employee.edit.socialSecurity",
  withholdingTaxEnabled: "factory.employee.edit.withholdingTax",
};

export const OFFICE_EMPLOYEE_FIELD_PERMISSION: Record<string, string> = {
  name: "office.employee.edit.name",
  phone: "office.employee.edit.phone",
  nationalId: "office.employee.edit.idAndAddress",
  address: "office.employee.edit.idAndAddress",
  position: "office.employee.edit.position",
  salary: "office.employee.edit.salary",
  isFreelance: "office.employee.edit.freelance",
  socialSecurityEnabled: "office.employee.edit.socialSecurity",
  socialSecurityAmount: "office.employee.edit.socialSecurity",
  otherIncomeAmount: "office.employee.edit.otherIncome",
  notes: "office.employee.edit.notes",
  isActive: "office.employee.edit.status",
  bankName: "office.employee.edit.bankAccount",
  bankAccountNumber: "office.employee.edit.bankAccount",
  bankAccountName: "office.employee.edit.bankAccount",
  hireDate: "office.employee.edit.employmentDates",
  resignDate: "office.employee.edit.employmentDates",
};

export const FACTORY_ROOM_FIELD_PERMISSION: Record<string, string> = {
  roomNumber: "factory.room.edit.roomNumber",
  location: "factory.room.edit.location",
  capacity: "factory.room.edit.capacity",
  notes: "factory.room.edit.notes",
  isActive: "factory.room.edit.status",
  headOccupantId: "factory.room.edit.head",
};

export const STAFF_ROOM_FIELD_PERMISSION: Record<string, string> = {
  roomNumber: "housing.room.edit.roomNumber",
  building: "housing.room.edit.building",
  capacity: "housing.room.edit.capacity",
  notes: "housing.room.edit.notes",
  isActive: "housing.room.edit.status",
  headOccupantId: "housing.room.edit.head",
};
