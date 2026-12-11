import type { MetadataRoute } from "next";
import { darkPalette as color } from "@/lib/palette";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "spamcheck",
    short_name: "spamcheck",
    description: "Tra cứu và báo cáo số điện thoại spam, lừa đảo.",
    start_url: "/",
    display: "standalone",
    background_color: color["bg"],
    theme_color: color["bg"],
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
    ],
  };
}
