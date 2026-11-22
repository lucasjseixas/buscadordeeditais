import type { MetadataRoute } from "next";
import { URL_SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: URL_SITE.toString(), changeFrequency: "daily", priority: 1 },
    { url: new URL("/?ver=previstos", URL_SITE).toString(), changeFrequency: "daily", priority: 0.8 },
  ];
}
