import { dscSheet, type DscRecord } from "@/lib/dsc/rules";
import { writeXlsx } from "@/lib/gst/writeXlsx";

/** Saves the register, or with no rows a blank template, as an Excel file. */
export function downloadRegister(records: DscRecord[], fileName: string, pins?: Record<string, string>) {
  const bytes = writeXlsx([dscSheet(records, pins)], { title: "DSC Register" });
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
