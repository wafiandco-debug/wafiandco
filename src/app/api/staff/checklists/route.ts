import { asStaff } from "@/lib/tasks/route";
import { checklistAction } from "@/lib/tasks/server";

export const POST = (req: Request) => asStaff(req, (db, me, body) => checklistAction(db, me, body));
