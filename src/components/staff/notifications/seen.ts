// Which of your open tasks you have already been told about, kept in this
// browser. Only task reference numbers are stored.
const key = (userId: string) => `staff.tasks.seen.${userId}`;

export function readSeen(userId: string): Set<string> | null {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
}

export function writeSeen(userId: string, ids: Iterable<string>) {
  try {
    localStorage.setItem(key(userId), JSON.stringify([...ids]));
  } catch {
    // Private browsing: pop-ups simply start afresh next time.
  }
}

/** For a task you gave to yourself, so it doesn't pop up. */
export function markSeen(userId: string, taskId: string) {
  const seen = readSeen(userId);
  if (seen) writeSeen(userId, seen.add(taskId));
}
