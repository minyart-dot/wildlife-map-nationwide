import type { SiteConfig } from "@wildlife/core";
export function importTs(file: string): Promise<Record<string, unknown>>;
export function loadSiteConfig(siteDir: string): Promise<SiteConfig>;
