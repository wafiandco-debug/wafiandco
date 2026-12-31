import { after } from "next/server";
import { notifyRepeats } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { loadWorkload } from "@/lib/tasks/workload";

export const maxDuration = 60;

export const GET = (req: Request) =>
  asStaff(req, (db, me) => loadWorkload(db, me, (ids) => after(() => notifyRepeats(db, ids))));
