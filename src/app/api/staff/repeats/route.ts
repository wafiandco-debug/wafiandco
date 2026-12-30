import { asStaff } from "@/lib/tasks/route";
import { repeatAction } from "@/lib/tasks/server";

export const POST = (req: Request) => asStaff(req, (db, me, body) => repeatAction(db, me, body));
