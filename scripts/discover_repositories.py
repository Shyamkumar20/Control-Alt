import argparse
import os
import re
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from urllib.parse import urlsplit

import requests
from dotenv import load_dotenv

from upload_to_supabase import create_supabase_client, upload_records

load_dotenv()

API_URL = "https://api.github.com/search/repositories"
DEFAULT_LIMIT = 10
MAX_LIMIT = 100
DEFAULT_MIN_STARS = 1000
DEFAULT_PER_CATEGORY = 1
DATABASE_PAGE_SIZE = 1000
MAX_PAGES_PER_QUERY = 3
MAX_SEARCH_REQUESTS = 30

SEARCH_QUERIES = {
    "productivity": [
        "productivity",
        "task-management",
    ],
    "developer-tools": [
        "developer-tools",
        "code-editor",
    ],
    "security": [
        "security",
        "password-manager",
    ],
    "design": [
        "design",
        "design-system",
    ],
    "devops": [
        "devops",
        "self-hosting",
    ],
    "ai": [
        "machine-learning",
        "artificial-intelligence",
    ],
    "music": [
        "music",
        "audio-processing",
        "music-streaming",
    ],
    "editing": [
        "video-editing",
        "image-editing",
        "subtitles",
    ],
    "video": [
        "video-streaming",
        "live-streaming",
        "media-server",
    ],
}

KNOWN_TOPICS = {
    topic for topics in SEARCH_QUERIES.values() for topic in topics
}


def build_search_query(topic, *, min_stars):
    return (
        f"topic:{topic} is:public stars:>={min_stars} "
        "fork:false archived:false"
    )


class DiscoveryError(RuntimeError):
    pass


class RateLimitError(DiscoveryError):
    pass


def parse_timestamp(value):
    if not isinstance(value, str) or not value.strip():
        return None

    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc)


def parse_limit(value):
    limit = int(value)
    if not 1 <= limit <= MAX_LIMIT:
        raise argparse.ArgumentTypeError(
            f"Limit must be between 1 and {MAX_LIMIT}"
        )
    return limit


def parse_min_stars(value):
    stars = int(value)
    if stars < 0 or stars > 1_000_000:
        raise argparse.ArgumentTypeError(
            "Minimum stars must be between 0 and 1000000"
        )
    return stars


def parse_per_category(value):
    count = int(value)
    if not 1 <= count <= MAX_LIMIT:
        raise argparse.ArgumentTypeError(
            f"Per-category count must be between 1 and {MAX_LIMIT}"
        )
    return count


def normalize_https_url(value):
    if not isinstance(value, str) or not value.strip():
        return None

    value = value.strip()
    if any(character.isspace() for character in value):
        return None

    try:
        parsed = urlsplit(value)
        parsed.port
    except ValueError:
        return None

    if (
        parsed.scheme.lower() != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
    ):
        return None

    return value


def normalize_topics(value):
    if not isinstance(value, list):
        return []

    topics = []
    seen = set()
    for topic in value:
        if not isinstance(topic, str):
            continue

        topic = topic.strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,49}", topic) or topic in seen:
            continue

        seen.add(topic)
        topics.append(topic)
        if len(topics) == 20:
            break

    return topics


def nonnegative_int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def normalize_repository(repo, *, fetched_at):
    if not isinstance(repo, dict):
        return None

    repo_id = repo.get("id")
    full_name = repo.get("full_name")
    name = repo.get("name")
    if (
        not isinstance(repo_id, int)
        or isinstance(repo_id, bool)
        or not isinstance(full_name, str)
        or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", full_name)
        or not isinstance(name, str)
        or not name.strip()
    ):
        return None

    html_url = normalize_https_url(repo.get("html_url"))
    if html_url is None:
        return None

    parsed_url = urlsplit(html_url)
    if (
        parsed_url.hostname.lower() != "github.com"
        or parsed_url.path.rstrip("/").casefold() != f"/{full_name}".casefold()
    ):
        return None

    topics = normalize_topics(repo.get("topics"))
    if not KNOWN_TOPICS.intersection(topics):
        return None

    created_at = parse_timestamp(repo.get("created_at"))
    if created_at is None:
        return None

    pushed_at = parse_timestamp(repo.get("pushed_at")) or created_at
    description = repo.get("description")
    if isinstance(description, str):
        description = " ".join(description.split()) or None
    else:
        description = None

    license_info = repo.get("license")
    if not isinstance(license_info, dict):
        license_info = {}

    license_spdx = license_info.get("spdx_id")
    language = repo.get("language")
    return {
        "github_repo_id": repo_id,
        "full_name": full_name,
        "name": name.strip(),
        "description": description,
        "html_url": html_url,
        "homepage": normalize_https_url(repo.get("homepage")),
        "license_spdx": license_spdx if isinstance(license_spdx, str) else None,
        "language": language if isinstance(language, str) else None,
        "topics": topics,
        "stars": nonnegative_int(repo.get("stargazers_count")),
        "forks": nonnegative_int(repo.get("forks_count")),
        "open_issues": nonnegative_int(repo.get("open_issues_count")),
        "created_at": created_at.isoformat(),
        "pushed_at": pushed_at.isoformat(),
        "fetched_at": fetched_at.astimezone(timezone.utc).isoformat(),
    }


class GitHubSearcher:
    def __init__(self, token=None):
        self.headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if token:
            self.headers["Authorization"] = f"Bearer {token}"

        self.session = requests.Session()
        self.interval = 2.2 if token else 6.5
        self.last_request_at = None

    def _throttle(self):
        if self.last_request_at is not None:
            elapsed = time.monotonic() - self.last_request_at
            if elapsed < self.interval:
                time.sleep(self.interval - elapsed)

        self.last_request_at = time.monotonic()

    def search(self, query, *, page, sort):
        self._throttle()

        try:
            response = self.session.get(
                API_URL,
                headers=self.headers,
                params={
                    "q": query,
                    "sort": sort,
                    "order": "desc",
                    "per_page": 100,
                    "page": page,
                },
                timeout=30,
            )
        except requests.RequestException:
            raise DiscoveryError("Unable to reach GitHub") from None

        if response.status_code in (403, 429):
            raise RateLimitError("GitHub search rate limit reached")

        if not response.ok:
            raise DiscoveryError(
                f"GitHub search failed with status {response.status_code}"
            )

        try:
            payload = response.json()
        except ValueError:
            raise DiscoveryError("GitHub returned an invalid response") from None

        items = payload.get("items") if isinstance(payload, dict) else None
        if not isinstance(items, list):
            raise DiscoveryError("GitHub returned an invalid response")

        return items


def load_existing_repositories(supabase):
    rows = []

    for start in range(0, sys.maxsize, DATABASE_PAGE_SIZE):
        try:
            result = (
                supabase.table("software")
                .select("github_repo_id,full_name")
                .order("github_repo_id")
                .range(start, start + DATABASE_PAGE_SIZE - 1)
                .execute()
            )
        except Exception:
            raise DiscoveryError("Unable to read existing repositories") from None

        if getattr(result, "error", None):
            raise DiscoveryError("Unable to read existing repositories")

        page = result.data or []
        if not isinstance(page, list):
            raise DiscoveryError("Unable to read existing repositories")

        rows.extend(page)
        if len(page) < DATABASE_PAGE_SIZE:
            break

    return rows


def discover_repositories(
    searcher,
    existing_ids,
    existing_names,
    target,
    *,
    min_stars,
    now,
    per_category=DEFAULT_PER_CATEGORY,
):
    if target <= 0:
        return []

    selected = []
    seen_ids = set(existing_ids)
    seen_names = {name.casefold() for name in existing_names}
    request_count = 0
    categories = list(SEARCH_QUERIES)
    rotation = (now.isocalendar().week - 1) % len(categories)
    categories = categories[rotation:] + categories[:rotation]

    for category_quota in (per_category, target):
        if len(selected) >= target or request_count >= MAX_SEARCH_REQUESTS:
            break

        for category in categories:
            if len(selected) >= target or request_count >= MAX_SEARCH_REQUESTS:
                break

            found_in_pass = 0
            for topic in SEARCH_QUERIES[category]:
                if (
                    len(selected) >= target
                    or found_in_pass >= category_quota
                    or request_count >= MAX_SEARCH_REQUESTS
                ):
                    break

                query = build_search_query(topic, min_stars=min_stars)
                for page in range(1, MAX_PAGES_PER_QUERY + 1):
                    if (
                        len(selected) >= target
                        or found_in_pass >= category_quota
                        or request_count >= MAX_SEARCH_REQUESTS
                    ):
                        break

                    request_count += 1
                    try:
                        items = searcher.search(query, page=page, sort="stars")
                    except RateLimitError:
                        return selected

                    for repo in items:
                        record = normalize_repository(repo, fetched_at=now)
                        if record is None or record["stars"] < min_stars:
                            continue

                        repo_id = record["github_repo_id"]
                        full_name = record["full_name"]
                        normalized_name = full_name.casefold()
                        if repo_id in seen_ids or normalized_name in seen_names:
                            continue

                        seen_ids.add(repo_id)
                        seen_names.add(normalized_name)
                        selected.append((category, record))
                        found_in_pass += 1

                        if len(selected) >= target or found_in_pass >= category_quota:
                            break

                    if len(items) < 100:
                        break

    return selected


def run_discovery(
    *,
    limit=DEFAULT_LIMIT,
    min_stars=DEFAULT_MIN_STARS,
    per_category=DEFAULT_PER_CATEGORY,
    dry_run=False,
    now=None,
):
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)

    try:
        supabase = create_supabase_client()
    except Exception:
        raise DiscoveryError("Supabase server credentials are not configured") from None

    rows = load_existing_repositories(supabase)
    existing_ids = {row["github_repo_id"] for row in rows if "github_repo_id" in row}
    existing_names = {
        row["full_name"].casefold()
        for row in rows
        if isinstance(row.get("full_name"), str)
    }
    searcher = GitHubSearcher(os.environ.get("GITHUB_TOKEN"))
    selected = discover_repositories(
        searcher,
        existing_ids,
        existing_names,
        limit,
        min_stars=min_stars,
        now=now,
        per_category=per_category,
    )
    records = []
    for category, record in selected:
        record["category"] = category
        records.append(record)

    if dry_run:
        print("Dry run: no database writes")
    elif records:
        try:
            upload_records(records)
        except Exception:
            raise DiscoveryError("Supabase upload failed") from None

    category_counts = Counter(category for category, _ in selected)
    action = "Would add" if dry_run else "Added"
    print(
        f"{action} {len(records)} repositories "
        f"(limit {limit}, per category {per_category}, min stars {min_stars})"
    )
    if category_counts:
        print("Search categories: " + ", ".join(
            f"{category}={count}" for category, count in sorted(category_counts.items())
        ))
    if dry_run:
        for category, record in selected:
            print(
                f"  - {record['full_name']} "
                f"({record['stars']} stars, {category})"
            )

    return len(records)


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Add one public, highly starred GitHub repository per category "
            "up to a per-run limit"
        )
    )
    parser.add_argument("--limit", type=parse_limit, default=DEFAULT_LIMIT)
    parser.add_argument(
        "--min-stars",
        type=parse_min_stars,
        default=DEFAULT_MIN_STARS,
    )
    parser.add_argument(
        "--per-category",
        type=parse_per_category,
        default=DEFAULT_PER_CATEGORY,
    )
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    try:
        run_discovery(
            limit=args.limit,
            min_stars=args.min_stars,
            per_category=args.per_category,
            dry_run=args.dry_run,
        )
    except Exception as error:
        message = str(error) if isinstance(error, DiscoveryError) else "Repository discovery failed"
        print(message, file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
