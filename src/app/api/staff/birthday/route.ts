import { asStaff } from "@/lib/tasks/route";
import { saveBirthday } from "@/lib/home/server";

export async function POST(req: Request) {
  return asStaff(req, (db, me, body) => saveBirthday(db, me, body));
}
