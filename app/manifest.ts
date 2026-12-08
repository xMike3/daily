import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Daily",
    short_name: "Daily",
    description: "Your day at a glance.",
    start_url: "/",
    display: "standalone",
    background_color: "#e6ebe5",
    theme_color: "#0f2c35",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the home-screen icon (Android) to jump straight in.
    shortcuts: [
      { name: "Music", url: "/music", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Logbook", url: "/journal", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Settings", url: "/settings", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
