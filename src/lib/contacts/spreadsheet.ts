import * as XLSX from "xlsx";

const EMAIL_HEADERS = new Set([
  "email",
  "mail",
  "e-mail",
  "email_address",
  "emailaddress",
  "e_mail",
]);

/** Convert an uploaded .xlsx/.xls workbook into CSV text (first sheet). */
export function workbookToCsv(bytes: Buffer): string {
  const workbook = XLSX.read(bytes, { type: "buffer", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("Spreadsheet has no sheets");
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
}

export function isSpreadsheetFilename(name: string) {
  const lower = name.toLowerCase();
  return lower.endsWith(".xlsx") || lower.endsWith(".xls");
}

export function isCsvFilename(name: string) {
  return name.toLowerCase().endsWith(".csv");
}

export function isEmailHeader(name: string) {
  return EMAIL_HEADERS.has(name.trim().toLowerCase());
}
