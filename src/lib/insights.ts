import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase";

// Shared with the sitemap so paginated pages beyond page 1 stay listed
// there automatically as more articles get published.
export const INSIGHTS_PER_PAGE = 5;

export type Insight = {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  date: string;
  category: string;
  author_name?: string | null;
  author_position?: string | null;
  author_photo_url?: string | null;
  view_count?: number | null;
  share_count?: number | null;
};

// Used until the Supabase "insights" table is configured (see SETUP.md),
// and as a safety net if the database is unreachable.
const fallbackInsights: Insight[] = [
  {
    slug: "gst-return-due-dates",
    title: "GST Return Due Dates You Shouldn't Miss",
    excerpt:
      "A quick reference to monthly, quarterly and annual GST filing deadlines, and how to avoid late fees.",
    content:
      "Staying on top of GST due dates is one of the simplest ways to avoid unnecessary late fees and interest. Monthly filers should track GSTR-1 and GSTR-3B deadlines closely, while quarterly filers under the QRMP scheme have their own separate timeline. Annual returns and reconciliation statements add a further layer to plan for.",
    date: "2026-06-15",
    category: "GST",
  },
  {
    slug: "itr-filing-checklist",
    title: "ITR Filing Checklist for This Assessment Year",
    excerpt:
      "The documents and disclosures individuals and businesses need in hand before filing their income tax return.",
    content:
      "Before filing your income tax return, it helps to gather your income statements, TDS certificates (Form 16/16A), bank interest certificates, investment proofs for deductions, and details of any capital gains or foreign assets. Businesses will additionally need their books of accounts and audit reports where applicable. Getting these ready in advance makes for a smoother, more accurate filing.",
    date: "2026-06-01",
    category: "ITR",
  },
  {
    slug: "why-a-virtual-cfo",
    title: "What a Virtual CFO Does for Growing Businesses",
    excerpt:
      "How outsourced financial oversight works for small and mid-sized businesses, covering budgeting, cash flow, and reporting.",
    content:
      "A Virtual CFO provides outsourced financial oversight — budgeting, cash flow forecasting, MIS reporting, and investor-ready statements. It is an option for businesses that have outgrown basic bookkeeping but do not yet have an in-house finance leadership team.",
    date: "2026-05-18",
    category: "Virtual CFO",
  },
];

// Every public page that reads articles goes through these two cached readers,
// so a visit no longer waits on the database. Cached for 60 seconds, and the
// admin save/delete routes expire the "insights" tag straight away.
const LIST_COLUMNS =
  "slug,title,excerpt,date,category,author_name,author_position,author_photo_url,view_count,share_count";

async function fetchInsightsFull(): Promise<Insight[]> {
  if (!supabase) return fallbackInsights;

  const { data, error } = await supabase
    .from("insights")
    .select("*")
    .order("date", { ascending: false });

  if (error || !data || data.length === 0) return fallbackInsights;
  return data as Insight[];
}

async function fetchInsightsList(): Promise<Insight[]> {
  if (!supabase) return fallbackInsights;

  const { data, error } = await supabase
    .from("insights")
    .select(LIST_COLUMNS)
    .order("date", { ascending: false });

  if (error || !data || data.length === 0) return fallbackInsights;
  // The list never shows article bodies, so they are not fetched.
  return (data as Omit<Insight, "content">[]).map((row) => ({ ...row, content: "" }));
}

// Full articles (with body): the article page and its share card.
export const getInsights = unstable_cache(fetchInsightsFull, ["insights-full"], {
  revalidate: 60,
  tags: ["insights"],
});

// Light list (no body): the Insights page, sitemap, feed and related articles.
export const getInsightsList = unstable_cache(fetchInsightsList, ["insights-list"], {
  revalidate: 60,
  tags: ["insights"],
});

export async function getInsight(slug: string): Promise<Insight | undefined> {
  const all = await getInsights();
  return all.find((post) => post.slug === slug);
}
