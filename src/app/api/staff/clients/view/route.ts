import { loadClientPage } from "@/lib/tasks/clientPage";
import { asStaff } from "@/lib/tasks/route";

export const GET = (req: Request) => asStaff(req, (db, me) => loadClientPage(db, me, new URL(req.url).searchParams.get("code")));
