import { deleteDsc, dscClients, exportPins, importDsc, listDsc, moveDsc, revealPin, saveDsc } from "@/lib/dsc/server";
import { asStaff } from "@/lib/tasks/route";
import { TaskError } from "@/lib/tasks/server";

export const maxDuration = 60;

export const GET = (req: Request) =>
  asStaff(req, (db) => {
    const params = new URL(req.url).searchParams;
    return params.has("clients") ? dscClients(db, params.get("q") ?? "", params.get("all") === "1") : listDsc(db);
  });

const ACTIONS = { save: saveDsc, move: moveDsc, pin: revealPin, pins: exportPins, delete: deleteDsc, import: importDsc };

export const POST = (req: Request) =>
  asStaff(req, (db, me, body) => {
    const action = (body as { action?: string } | null)?.action ?? "";
    if (!Object.hasOwn(ACTIONS, action)) throw new TaskError(400, "Unknown request.");
    return ACTIONS[action as keyof typeof ACTIONS](db, me, body);
  });
