import type { Metadata } from "next";
import JournalPage from "@/components/JournalPage";

export const metadata: Metadata = { title: "Logbook · Daily" };

export default function Page() {
  return <JournalPage />;
}
