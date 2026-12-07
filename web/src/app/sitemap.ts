import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

const PATHS = ["/", "/docs/", "/download/", "/try/", "/benchmark/", "/tokenomics/", "/terms/", "/privacy/", "/refunds/"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((p) => ({ url: `${SITE_URL}${p}` }));
}
