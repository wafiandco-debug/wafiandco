import { after } from "next/server";
import { notifyRepeats } from "@/lib/push/server";
import { loadDay } from "@/lib/tasks/day";
import { asStaff } from "@/lib/tasks/route";

export const maxDuration = 60;

export const GET = (req: Request) => asStaff(req, (db, me) => loadDay(db, me, (ids) => after(() => notifyRepeats(db, ids))));
