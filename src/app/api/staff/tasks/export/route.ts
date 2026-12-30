import { asStaff } from "@/lib/tasks/route";
import { exportTasks } from "@/lib/tasks/server";

export const GET = (req: Request) => asStaff(req, async (db, me) => ({ tasks: await exportTasks(db, me) }));
