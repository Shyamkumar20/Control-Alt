import { CATEGORIES } from "@/lib/categories";
import { getToolCategory } from "@/lib/directory";
import type { ToolListItem } from "@/lib/types";

export interface LandingCategory {
  slug: string;
  name: string;
  count: number;
}

export interface LandingThreshold {
  value: number;
  label: string;
  count: number;
}

export interface LandingTab {
  label: string;
  count: number;
}

export interface LandingData {
  total: number;
  thresholds: LandingThreshold[];
  tabs: LandingTab[];
  categories: LandingCategory[];
}

const DOCKER_TOPICS = new Set([
  "docker",
  "docker-compose",
  "self-hosted",
  "selfhosted",
  "self-hosting",
  "homelab",
]);

const STAR_THRESHOLDS = [0, 100, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000];
const DAY_MS = 24 * 60 * 60 * 1000;

function thresholdLabel(value: number): string {
  if (value === 0) return "Any";
  if (value >= 1_000) return `${value / 1_000}k+`;
  return `${value}+`;
}

/**
 * Derives the landing page's figures from the same rows the directory lists,
 * so every number on the marketing page is counted, never typed.
 */
export function buildLandingData(tools: ToolListItem[]): LandingData {
  const byStars = [...tools].sort((a, b) => b.stars - a.stars || a.id - b.id);

  const thresholds: LandingThreshold[] = STAR_THRESHOLDS.map((value) => ({
    value,
    label: thresholdLabel(value),
    count: byStars.filter((tool) => tool.stars >= value).length,
  }));

  const categories: LandingCategory[] = CATEGORIES.map((category) => ({
    slug: category.slug,
    name: category.name,
    count: tools.filter(
      (tool) => getToolCategory(tool)?.slug === category.slug
    ).length,
  })).filter((category) => category.count > 0);

  const now = Date.now();
  const isTrending = (tool: ToolListItem) =>
    tool.stars >= 10_000 && now - Date.parse(tool.pushedAt) <= 90 * DAY_MS;
  const isSelfHosted = (tool: ToolListItem) =>
    tool.topics.some((topic) => DOCKER_TOPICS.has(topic.toLowerCase()));

  const tabs: LandingTab[] = [
    { label: "All software", count: tools.length },
    { label: "Trending", count: tools.filter(isTrending).length },
    { label: "Docker / Self-host", count: tools.filter(isSelfHosted).length },
  ];

  return {
    total: tools.length,
    thresholds,
    tabs,
    categories,
  };
}
