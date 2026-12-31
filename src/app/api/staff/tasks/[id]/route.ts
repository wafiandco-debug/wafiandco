import { after } from "next/server";
import { notifyAssignee, notifyTask } from "@/lib/push/server";
import { asStaff } from "@/lib/tasks/route";
import { deleteTask, getTask, updateTask, type HandOff } from "@/lib/tasks/server";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, (db, me) => getTask(db, me, id));
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, async (db, me, body) => {
    const handOffs: HandOff[] = [];
    const result = await updateTask(db, me, id, body, (h) => handOffs.push(h));
    const [handOff] = handOffs;
    // Sent after the reply, so ticking isn't held up.
    if (handOff) after(() => notifyTask(db, me, id, { holder: handOff.moved, pool: handOff.waiting, heading: "A task is with you now" }));
    else if ((body as { action?: string } | null)?.action === "transfer") after(() => notifyAssignee(db, me, id));
    return result;
  });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  return asStaff(req, (db, me) => deleteTask(db, me, id));
}
