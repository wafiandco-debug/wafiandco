import { pushStatus, subscribe, testPush, unsubscribe } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { TaskError } from "@/lib/tasks/server";

export const GET = (req: Request) => asStaff(req, (db) => pushStatus(db));

export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    const b = body as { action?: string; subscription?: unknown; endpoint?: unknown } | null;
    if (b?.action === "subscribe") return subscribe(db, me, b.subscription);
    if (b?.action === "unsubscribe") return unsubscribe(db, me, b.endpoint);
    if (b?.action === "test") return testPush(db, me);
    throw new TaskError(400, "Unknown action.");
  });
