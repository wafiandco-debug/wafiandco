// Shown the moment a menu link is clicked, while the page is being prepared.
export default function Loading() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Loading…</span>
      <div className="staff-shimmer h-8 w-48 rounded-lg" />
      <div className="staff-shimmer h-28 rounded-2xl" />
      <div className="staff-shimmer h-28 rounded-2xl" />
      <div className="staff-shimmer h-28 rounded-2xl" />
    </div>
  );
}
