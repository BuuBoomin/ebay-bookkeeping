import type { MetadataRoute } from "next";

// Lets "Add to Home Screen" install the site like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Resale Ledger",
    short_name: "Ledger",
    description: "Bookkeeping for your eBay sales, purchases and expenses.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f5f7",
    theme_color: "#0f766e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
