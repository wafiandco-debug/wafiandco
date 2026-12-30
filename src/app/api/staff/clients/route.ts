import { deleteClient, importClients, saveClient, allClients, searchClients } from "@/lib/tasks/clients";
import { asStaff } from "@/lib/tasks/route";

// GET ?q=&page= returns one page; GET ?all=1 returns everything, for export.
export const GET = (req: Request) =>
  asStaff(req, (db, me) => {
    const p = new URL(req.url).searchParams;
    return p.get("all") ? allClients(db, me) : searchClients(db, me, p.get("q") ?? "", Number(p.get("page")));
  });

export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    const action = (body as { action?: string } | null)?.action;
    if (action === "import") return importClients(db, me, body);
    if (action === "delete") return deleteClient(db, me, body);
    return saveClient(db, me, body);
  });
