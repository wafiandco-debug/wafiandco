import type { Metadata } from "next";
import TaskBoard from "@/components/staff/tasks/TaskBoard";

export const metadata: Metadata = { title: "Tasks | Staff" };

export default function TasksPage() {
  return <TaskBoard />;
}
