import { after } from "next/server";
import { notifyBulk } from "@/lib/push/server";
import { bulkCreate } from "@/lib/tasks/bulk";
import { asStaff } from "@/lib/tasks/route";
import { TaskError } from "@/lib/tasks/server";
import { canManage } from "@/lib/tasks/rules";

export const maxDuration = 60;

export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    // Sent once, after the last batch: one notification per person, not one per task.
    const { action, ids } = (body ?? {}) as { action?: unknown; ids?: unknown };
    if (action !== "announce") return bulkCreate(db, me, body);
    if (!canManage(me.role)) throw new TaskError(403, "Only a Manager or Super Admin can do this.");
    after(() => notifyBulk(db, me, ids));
    return { ok: true };
  });
