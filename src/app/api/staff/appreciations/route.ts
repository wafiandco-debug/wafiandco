import { asStaff } from "@/lib/tasks/route";
import { appreciate, appreciationState } from "@/lib/home/server";

export async function GET(req: Request) {
  const taskId = new URL(req.url).searchParams.get("taskId");
  return asStaff(req, (db, me) => appreciationState(db, me, taskId));
}

export async function POST(req: Request) {
  return asStaff(req, (db, me, body) => appreciate(db, me, body));
}
