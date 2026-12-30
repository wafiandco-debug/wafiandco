import type { ClientView } from "@/lib/tasks/clientRules";
import { allClients, clientFacets, deleteClient, importClients, saveClient, searchClients } from "@/lib/tasks/clients";
import { asStaff } from "@/lib/tasks/route";

// GET ?q=&page=&sort=&dir= and column filters returns one page; ?all=1 returns
// everything, for export; ?facets=1 returns the values for the filters.
export const GET = (req: Request) =>
  asStaff(req, (db, me) => {
    const p = new URL(req.url).searchParams;
    if (p.get("all")) return allClients(db, me);
    if (p.get("facets")) return clientFacets(db, me);
    return searchClients(db, me, p.get("q") ?? "", Number(p.get("page")), Object.fromEntries(p) as Partial<ClientView>);
  });

export const POST = (req: Request) =>
  asStaff(req, async (db, me, body) => {
    const action = (body as { action?: string } | null)?.action;
    if (action === "import") return importClients(db, me, body);
    if (action === "delete") return deleteClient(db, me, body);
    return saveClient(db, me, body);
  });
