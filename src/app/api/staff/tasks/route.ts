import { after } from "next/server";
import { notifyRepeats, notifyTask } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { createTask, loadBoard } from "@/lib/tasks/server";

// A first-of-the-month run can have many repeating tasks to make.
export const maxDuration = 60;

export const GET = (req: Request) =>
  asStaff(req, (db, me) =>
    // Opening the list can make a repeating task that has become due.
    loadBoard(db, me, (ids) => after(() => notifyRepeats(db, ids)))
  );
export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    const created = await createTask(db, me, body);
    // Sent after the reply, so saving the task isn't held up.
    const { id } = created;
    if (id) after(() => notifyTask(db, me, id, { holder: true, pool: true }));
    return created;
  });
