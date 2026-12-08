import type { Metadata } from "next";
import MusicPage from "@/components/Music";

export const metadata: Metadata = { title: "Music · Daily" };

export default function Page() {
  return <MusicPage />;
}
