import { myAssignments } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";

export const GET = (req: Request) => asStaff(req, (db, me) => myAssignments(db, me));
