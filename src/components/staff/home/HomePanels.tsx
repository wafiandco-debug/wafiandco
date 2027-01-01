// The dashboard's friendly parts: greetings and birthdays, the noticeboard,
// your progress and any appreciation sent to you.
import Link from "next/link";
import { CARD } from "@/components/staff/ui";
import CelebrateOnce from "@/components/staff/home/CelebrateOnce";
import { formatDate } from "@/lib/tasks/rules";
import type { Home } from "@/lib/home/server";

const firstName = (name: string) => name.replace(/^(CA|CS|CMA|Adv\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, "").split(" ")[0];

export function Greetings({ home, userId, name }: { home: Home; userId: string; name: string }) {
  const banners = [
    ...(home.myBirthday
      ? [{ key: "me", emoji: "🎂", title: `Happy birthday, ${firstName(name)}!`, body: "Wishing you a wonderful year ahead, from all of us." }]
      : []),
    ...home.greetings.map((g) => ({ key: g.id, emoji: "🎉", title: g.title, body: g.body })),
    ...(home.birthdays.length
      ? [{ key: "others", emoji: "🎈", title: `Birthday today: ${home.birthdays.join(", ")}`, body: "Do send your wishes." }]
      : []),
  ];
  if (!banners.length) return null;
  return (
    <div className="space-y-3">
      {home.myBirthday && <CelebrateOnce id={`birthday:${userId}:${home.today}`} />}
      {banners.map((b) => (
        <section key={b.key} className="staff-greeting flex items-center gap-4 rounded-2xl border border-saffron/40 px-5 py-4">
          <span aria-hidden="true" className="staff-wave text-3xl">{b.emoji}</span>
          <div className="min-w-0">
            <h2 className="break-words font-serif text-xl text-navy">{b.title}</h2>
            {b.body && <p className="mt-0.5 break-words text-sm text-navy/70">{b.body}</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

export function Noticeboard({ home, manage }: { home: Home; manage: boolean }) {
  // Nothing to show to anyone else until the database script has been run.
  if (!home.ready && !manage) return null;
  return (
    <section className={`${CARD} min-w-0`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-xl text-navy">Noticeboard</h2>
        {manage && (
          <Link href="/staff/noticeboard" className="shrink-0 text-sm font-medium text-navy underline-offset-2 hover:text-saffron hover:underline">
            Manage →
          </Link>
        )}
      </div>
      {!home.ready ? (
        <p className="mt-3 text-sm text-navy/60">The noticeboard needs its database script before it can be used.</p>
      ) : home.notices.length === 0 ? (
        <p className="mt-3 text-sm text-navy/60">No announcements just now.</p>
      ) : (
        <ul className="staff-stagger mt-3 space-y-3">
          {home.notices.map((n) => (
            <li key={n.id} className="border-l-2 border-saffron pl-3">
              <p className="break-words font-medium text-navy">{n.title}</p>
              {n.kind === "holiday" && (
                <p className="text-xs font-medium text-navy/60">
                  Holiday: {formatDate(n.startsOn)}
                  {n.endsOn !== n.startsOn && ` to ${formatDate(n.endsOn)}`}
                </p>
              )}
              {n.body && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-navy/70">{n.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ProgressRing({ home }: { home: Home }) {
  const p = home.progress;
  if (!p) return null;
  const total = p.done + p.left;
  const share = total ? p.done / total : 0;
  const R = 44;
  const round = 2 * Math.PI * R;
  const month = new Date(`${home.today}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });
  return (
    <section className={`${CARD} min-w-0`}>
      <h2 className="font-serif text-xl text-navy">My progress</h2>
      <p className="text-xs text-navy/60">{month}</p>
      <div className="mt-3 flex items-center gap-5">
        <div className="relative h-28 w-28 shrink-0">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="9" className="stroke-navy/10" />
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={round}
              strokeDashoffset={round * (1 - share)}
              className="staff-ring-fill stroke-saffron"
              style={{ ["--round" as string]: round, opacity: share ? 1 : 0 }}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-serif text-2xl text-navy">
            {total ? `${Math.round(share * 100)}%` : "—"}
          </span>
        </div>
        <div className="min-w-0 text-sm text-navy">
          {total ? (
            <>
              <p className="font-medium">
                {p.done} of {total} done
              </p>
              <p className="mt-1 text-navy/70">{p.onTime} finished on time</p>
              {p.left === 0 && <p className="mt-1 font-medium text-emerald-700">All clear. Well done!</p>}
            </>
          ) : (
            <p className="text-navy/60">No tasks due or finished this month yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function Appreciations({ home }: { home: Home }) {
  if (!home.appreciations.length) return null;
  return (
    <section className={CARD}>
      <CelebrateOnce id={`appreciation:${home.appreciations[0].id}`} />
      <h2 className="font-serif text-xl text-navy">
        <span aria-hidden="true">👏 </span>Appreciation for you
      </h2>
      <ul className="staff-stagger mt-3 space-y-3">
        {home.appreciations.map((a) => (
          <li key={a.id} className="border-l-2 border-saffron pl-3">
            <p className="break-words text-navy">
              <span className="font-medium">{a.from}</span> said well done on {a.taskTitle}
            </p>
            {a.message && <p className="break-words text-sm italic text-navy/70">“{a.message}”</p>}
            <p className="text-xs text-navy/50">{new Date(a.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
