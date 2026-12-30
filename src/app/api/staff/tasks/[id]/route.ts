import { after } from "next/server";
import { notifyAssignee } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { deleteTask, getTask, updateTask } from "@/lib/tasks/server";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, (db, me) => getTask(db, me, id));
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, async (db, me, body) => {
    const result = await updateTask(db, me, id, body);
    if ((body as { action?: string } | null)?.action === "transfer") after(() => notifyAssignee(db, me, id));
    return result;
  });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, (db, me) => deleteTask(db, me, id));
}
