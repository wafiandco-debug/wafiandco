import type { Metadata } from "next";
import TaskView from "@/components/staff/tasks/TaskView";

export const metadata: Metadata = { title: "Task | Staff" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TaskView id={encodeURIComponent(id)} />;
}
