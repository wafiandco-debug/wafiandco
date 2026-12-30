"use client";

import { INPUT } from "@/components/staff/ui";
import {
  FREQUENCIES,
  comingPeriods,
  creationDate,
  dueDateOf,
  formatDate,
  periodMonthLabel,
  periodStart,
  shiftPeriod,
  type Frequency,
  type Schedule,
} from "@/lib/tasks/rules";

/** The schedule while it is being typed. */
export interface ScheduleDraft {
  frequency: Frequency;
  createMonth: number;
  createDay: string;
  dueMonth: number;
  dueDay: string;
}

export const NEW_SCHEDULE: ScheduleDraft = { frequency: "monthly", createMonth: 1, createDay: "1", dueMonth: 1, dueDay: "10" };

export const toDraft = (s: Schedule): ScheduleDraft => ({
  frequency: s.frequency,
  createMonth: s.createMonth,
  createDay: String(s.createDay),
  dueMonth: s.dueMonth,
  dueDay: String(s.dueDay),
});

/** The typed values as a schedule, or null while they are incomplete. */
export function toSchedule(d: ScheduleDraft): Schedule | null {
  const createDay = Number(d.createDay);
  const dueDay = Number(d.dueDay);
  const ok = (n: number) => Number.isInteger(n) && n >= 1 && n <= 31;
  return ok(createDay) && ok(dueDay)
    ? { frequency: d.frequency, createMonth: d.createMonth, createDay, dueMonth: d.dueMonth, dueDay }
    : null;
}

// How often, which day the task is made and which day it is due, with the
// resulting dates written out so there is nothing to work out.
export default function ScheduleFields({
  value,
  onChange,
  today,
  hasThisPeriod,
}: {
  value: ScheduleDraft;
  onChange: (next: ScheduleDraft) => void;
  today: string;
  /** True if this month's, quarter's... copy exists or is being made now. */
  hasThisPeriod: boolean;
}) {
  const { unit, months } = FREQUENCIES[value.frequency];
  const schedule = toSchedule(value);

  let coming: string[] = [];
  if (schedule) {
    const current = periodStart(today, schedule.frequency);
    const last = hasThisPeriod ? current : shiftPeriod(current, schedule.frequency, -1);
    coming = comingPeriods(last, schedule, 3).map((p) => {
      const made = creationDate(p, schedule);
      return `${made <= today ? "Today" : formatDate(made)} (due ${formatDate(dueDateOf(p, schedule))})`;
    });
  }

  // "Make it on" and "Due on": the month within the period, then the day.
  const when = (monthKey: "createMonth" | "dueMonth", dayKey: "createDay" | "dueDay", title: string) => (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium text-navy">{title}</legend>
      <div className="flex gap-2">
        {months > 1 && (
          <select
            aria-label={`${title}: month of the ${unit}`}
            value={value[monthKey]}
            onChange={(e) => onChange({ ...value, [monthKey]: Number(e.target.value) })}
            className={`${INPUT} staff-appear min-w-0`}
          >
            {Array.from({ length: months }, (_, i) => (
              <option key={i} value={i + 1}>
                {periodMonthLabel(value.frequency, i + 1)}
              </option>
            ))}
          </select>
        )}
        <span className={`flex items-center gap-2 text-sm text-navy/70 ${months > 1 ? "shrink-0" : "w-full"}`}>
          <span className="mt-1.5">Day</span>
          <input
            aria-label={`${title}: day`}
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={31}
            value={value[dayKey]}
            onChange={(e) => onChange({ ...value, [dayKey]: e.target.value })}
            className={`${INPUT} ${months > 1 ? "!w-20" : ""}`}
          />
        </span>
      </div>
    </fieldset>
  );

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-navy sm:col-span-2">
          How often
          <select
            value={value.frequency}
            onChange={(e) => onChange({ ...value, frequency: e.target.value as Frequency, createMonth: 1, dueMonth: 1 })}
            className={`${INPUT} sm:!w-1/2`}
          >
            {Object.entries(FREQUENCIES).map(([key, f]) => (
              <option key={key} value={key}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {when("createMonth", "createDay", "Create the task on")}
        {when("dueMonth", "dueDay", "Due on")}
      </div>
      <p className="mt-2 text-xs text-navy/60">
        {value.frequency === "monthly" ? "Days are days of the month. " : "Quarters and years start from April. "}
        A due date earlier than the creation date falls in the next {unit}. Day 31 means the last day in shorter months.
      </p>
      {coming.length > 0 && (
        <p key={coming.join()} className="staff-appear mt-2 rounded-lg bg-saffron/10 px-3 py-2 text-sm text-navy">
          <span className="font-medium">Next:</span> {coming.join(" · ")}
        </p>
      )}
    </div>
  );
}
