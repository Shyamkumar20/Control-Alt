import { CATEGORIES } from "@/lib/categories";
import type { ToolListItem } from "@/lib/types";

export interface LandingRow {
  fullName: string;
  name: string;
  description: string;
  license: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  htmlUrl: string;
  createdAt: string;
}

export interface LandingCategory {
  slug: string;
  name: string;
  count: number;
  tools: { name: string; stars: number }[];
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
  rows: LandingRow[];
  showcase: LandingRow[];
  recent: LandingRow[];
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

function toRow(tool: ToolListItem): LandingRow {
  return {
    fullName: tool.fullName,
    name: tool.name,
    description: tool.description,
    license: tool.license,
    language: tool.language,
    stars: tool.stars,
    forks: tool.forks,
    topics: tool.topics,
    htmlUrl: tool.htmlUrl,
    createdAt: tool.createdAt,
  };
}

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

  const categories: LandingCategory[] = CATEGORIES.map((category) => {
    const inCategory = byStars.filter((tool) =>
      tool.topics.some((topic) => category.topics.includes(topic.toLowerCase()))
    );

    return {
      slug: category.slug,
      name: category.name,
      count: inCategory.length,
      tools: inCategory.slice(0, 3).map((tool) => ({
        name: tool.name,
        stars: tool.stars,
      })),
    };
  }).filter((category) => category.count > 0);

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

  const trending = byStars.find(isTrending);
  const selfHosted = byStars.find(isSelfHosted);

  const showcase = [byStars[0], trending, selfHosted]
    .filter((tool): tool is ToolListItem => Boolean(tool))
    .filter((tool, index, list) => list.findIndex((t) => t.id === tool.id) === index)
    .map(toRow);

  const recent = [...tools]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)
    .slice(0, 6)
    .map(toRow);

  return {
    total: tools.length,
    thresholds,
    tabs,
    categories,
    rows: byStars.slice(0, 5).map(toRow),
    showcase,
    recent,
  };
}
