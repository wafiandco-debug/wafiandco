import { after } from "next/server";
import { notifyAssignee } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { createTask, loadBoard } from "@/lib/tasks/server";

export const GET = (req: Request) => asStaff(req, (db, me) => loadBoard(db, me));
export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    const created = await createTask(db, me, body);
    // Sent after the reply, so saving the task isn't held up.
    after(() => notifyAssignee(db, me, created.id));
    return created;
  });
