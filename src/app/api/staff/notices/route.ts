import { asStaff } from "@/lib/tasks/route";
import { noticeAction } from "@/lib/home/server";

export async function POST(req: Request) {
  return asStaff(req, (db, me, body) => noticeAction(db, me, body));
}
