"use client";

import DataCheckDetails from "@/components/staff/gst/DataCheckDetails";
import FileWorkbench from "@/components/staff/gst/FileWorkbench";

export default function DataCheck() {
  return (
    <FileWorkbench tool="data-check" kinds={["gstr2b", "gstr1", "sales", "purchase"]} defaultKind="gstr2b">
      {(ctx) => <DataCheckDetails prepared={ctx.prepared} />}
    </FileWorkbench>
  );
}
