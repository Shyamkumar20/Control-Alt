"use server";

import { revalidatePath } from "next/cache";
import { getCategoryBySlug } from "@/lib/categories";
import { toolHref } from "@/lib/directory";
import type {
  SubmitToolErrors,
  SubmitToolState,
} from "@/lib/submission";
import { createAdminClient } from "@/lib/supabase-admin";
import type { SoftwareInsert } from "@/types/database";
import { validateGitHubUrl, validateHttpsUrl } from "@/lib/url-validator";

const GITHUB_API = "https://api.github.com/repos";
const GITHUB_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const TOPIC_PATTERN = /^[a-z0-9][a-z0-9-]{0,49}$/;

const MAX_NAME = 100;
const MAX_DESCRIPTION = 600;
const MAX_URL = 300;

interface GitHubRepository {
  id: number;
  full_name: string;
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  forks: number;
  open_issues: number;
  created_at: string;
  pushed_at: string;
  license_spdx: string | null;
}

type RepositoryLookup =
  | { ok: true; repository: GitHubRepository }
  | { ok: false; reason: "not-found" | "rate-limit" | "unavailable" };

function readText(formData: FormData, key: string, maxLength: number): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function isoOr(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? fallback : new Date(timestamp).toISOString();
}

function normalizeTopics(values: unknown, primaryTopic: string): string[] {
  const topics: string[] = [];
  const seen = new Set<string>();

  function add(value: unknown) {
    if (typeof value !== "string" || topics.length >= 20) return;

    const topic = value.trim().toLowerCase();
    if (!TOPIC_PATTERN.test(topic) || seen.has(topic)) return;

    seen.add(topic);
    topics.push(topic);
  }

  add(primaryTopic);

  if (Array.isArray(values)) {
    for (const value of values) {
      if (topics.length >= 20) break;
      add(value);
    }
  }

  return topics;
}

function parseGitHubUrl(raw: string): string | null {
  const url = validateGitHubUrl(raw);
  if (!url) return null;

  const segments = new URL(url).pathname.split("/").filter(Boolean);
  if (segments.length !== 2) return null;

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");
  if (!GITHUB_SEGMENT.test(owner) || !GITHUB_SEGMENT.test(repo)) {
    return null;
  }

  return `${owner}/${repo}`;
}

async function lookupRepository(fullName: string): Promise<RepositoryLookup> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ControlAlt-Submit",
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${GITHUB_API}/${fullName}`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  if (response.status === 404) return { ok: false, reason: "not-found" };
  if (response.status === 403 || response.status === 429) {
    return { ok: false, reason: "rate-limit" };
  }
  if (!response.ok) return { ok: false, reason: "unavailable" };

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  if (!payload || typeof payload !== "object") {
    return { ok: false, reason: "unavailable" };
  }

  const data = payload as Record<string, unknown>;
  const id = data.id;
  const repoFullName = asString(data.full_name);
  const name = asString(data.name);
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !repoFullName ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoFullName) ||
    !name
  ) {
    return { ok: false, reason: "unavailable" };
  }

  const now = new Date().toISOString();
  const license = data.license;
  const spdx =
    license && typeof license === "object"
      ? asString((license as Record<string, unknown>).spdx_id)
      : null;

  return {
    ok: true,
    repository: {
      id,
      full_name: repoFullName,
      name,
      description: asString(data.description),
      html_url:
        validateGitHubUrl(asString(data.html_url)) ??
        `https://github.com/${repoFullName}`,
      homepage: validateHttpsUrl(asString(data.homepage)),
      language: asString(data.language),
      topics: Array.isArray(data.topics) ? data.topics : [],
      stars: nonNegativeInt(data.stargazers_count),
      forks: nonNegativeInt(data.forks_count),
      open_issues: nonNegativeInt(data.open_issues_count),
      created_at: isoOr(data.created_at, now),
      pushed_at: isoOr(data.pushed_at, now),
      license_spdx:
        spdx && spdx.toUpperCase() !== "NOASSERTION" ? spdx : null,
    },
  };
}

function errorState(
  message: string,
  errors: SubmitToolErrors = {}
): SubmitToolState {
  return { status: "error", message, errors };
}

export async function submitTool(
  _previousState: SubmitToolState,
  formData: FormData
): Promise<SubmitToolState> {
  // Hidden field for bots. Return a success-shaped response without writing.
  if (readText(formData, "company", 100)) {
    return {
      status: "success",
      message: "Thanks! Your submission was received.",
      errors: {},
    };
  }

  const name = readText(formData, "name", MAX_NAME);
  const categorySlug = readText(formData, "category", 50);
  const description = readText(formData, "description", MAX_DESCRIPTION);
  const githubUrl = readText(formData, "githubUrl", MAX_URL);
  const websiteUrl = readText(formData, "websiteUrl", MAX_URL);

  const errors: SubmitToolErrors = {};
  const category = getCategoryBySlug(categorySlug);
  const fullName = parseGitHubUrl(githubUrl);

  if (name.length < 2) {
    errors.name = "Enter a tool name between 2 and 100 characters.";
  }
  if (!category) {
    errors.category = "Choose a category.";
  }
  if (description.length < 10) {
    errors.description = "Write a description of at least 10 characters.";
  }
  if (!fullName) {
    errors.githubUrl =
      "Enter a public repository URL like https://github.com/owner/repo.";
  }

  let website: string | null = null;
  if (websiteUrl) {
    website = validateHttpsUrl(websiteUrl);
    if (!website) {
      errors.websiteUrl = "Enter a valid https:// URL, or leave this blank.";
    }
  }

  if (Object.keys(errors).length > 0) {
    return errorState("Please fix the highlighted fields.", errors);
  }

  if (!category || !fullName) {
    return errorState("Please fix the highlighted fields.", errors);
  }

  const lookup = await lookupRepository(fullName);
  if (!lookup.ok) {
    if (lookup.reason === "not-found") {
      return errorState("That repository could not be found.", {
        githubUrl: "Make sure the repository is public and the URL is correct.",
      });
    }
    if (lookup.reason === "rate-limit") {
      return errorState(
        "GitHub is rate-limiting repository lookups right now. Please try again shortly."
      );
    }
    return errorState(
      "We could not verify that repository with GitHub. Please try again."
    );
  }

  const repository = lookup.repository;

  let admin;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("[submit] admin client unavailable", error);
    return errorState("Submissions are temporarily unavailable.");
  }

  const { data: existing, error: lookupError } = await admin
    .from("software")
    .select("full_name")
    .eq("github_repo_id", repository.id)
    .maybeSingle();

  if (lookupError) {
    console.error("[submit] existing repository lookup failed", {
      code: lookupError.code,
      message: lookupError.message,
    });
    return errorState("We could not save this submission. Please try again.");
  }

  if (existing) {
    return {
      status: "exists",
      message: `${existing.full_name} is already in the directory.`,
      errors: {},
      toolPath: toolHref(existing.full_name),
    };
  }

  const now = new Date().toISOString();
  const record: SoftwareInsert = {
    github_repo_id: repository.id,
    full_name: repository.full_name,
    name,
    description,
    html_url: repository.html_url,
    homepage: website ?? repository.homepage,
    license_spdx: repository.license_spdx,
    language: repository.language,
    topics: normalizeTopics(repository.topics, category.primaryTopic),
    stars: repository.stars,
    forks: repository.forks,
    open_issues: repository.open_issues,
    created_at: repository.created_at,
    pushed_at: repository.pushed_at,
    fetched_at: now,
    category: category.slug,
  };

  const { error: insertError } = await admin.from("software").insert(record);

  if (insertError) {
    if (insertError.code === "23505") {
      return {
        status: "exists",
        message: `${repository.full_name} is already in the directory.`,
        errors: {},
        toolPath: toolHref(repository.full_name),
      };
    }

    console.error("[submit] insert failed", {
      code: insertError.code,
      message: insertError.message,
    });
    return errorState("We could not save this submission. Please try again.");
  }

  const path = toolHref(record.full_name);
  revalidatePath("/");
  revalidatePath("/directory");
  revalidatePath("/categories");
  revalidatePath(path);

  return {
    status: "success",
    message: `${name} was added to ${category.name}.`,
    errors: {},
    toolPath: path,
    categoryName: category.name,
  };
}
