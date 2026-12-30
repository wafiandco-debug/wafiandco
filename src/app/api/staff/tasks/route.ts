import { asStaff } from "@/lib/tasks/route";
import { createTask, loadBoard } from "@/lib/tasks/server";

export const GET = (req: Request) => asStaff(req, (db, me) => loadBoard(db, me));
export const POST = (req: Request) => asStaff(req, (db, me, body) => createTask(db, me, body));
