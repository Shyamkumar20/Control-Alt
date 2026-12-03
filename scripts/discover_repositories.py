import argparse
import math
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
DEFAULT_START_AT = "2026-11-29T00:00:00Z"
DEFAULT_END_AT = "2026-12-14T00:00:00Z"
DEFAULT_LIMIT = 100
DATABASE_PAGE_SIZE = 1000
MAX_PAGES_PER_QUERY = 3
MAX_SEARCH_REQUESTS = 30

SEARCH_QUERIES = {
    "productivity": [
        "topic:productivity stars:>=20",
        "topic:task-management stars:>=20",
    ],
    "developer-tools": [
        "topic:developer-tools stars:>=20",
        "topic:code-editor stars:>=20",
    ],
    "security": [
        "topic:security stars:>=20",
        "topic:password-manager stars:>=20",
    ],
    "design": [
        "topic:design stars:>=20",
        "topic:design-system stars:>=20",
    ],
    "devops": [
        "topic:devops stars:>=20",
        "topic:self-hosting stars:>=20",
    ],
    "ai": [
        "topic:machine-learning stars:>=20",
        "topic:artificial-intelligence stars:>=20",
    ],
    "music": [
        "topic:music stars:>=10",
        "topic:audio-processing stars:>=10",
        "topic:music-streaming stars:>=10",
    ],
    "editing": [
        "topic:video-editing stars:>=10",
        "topic:image-editing stars:>=10",
        "topic:subtitles stars:>=10",
    ],
    "video": [
        "topic:video-streaming stars:>=10",
        "topic:live-streaming stars:>=10",
        "topic:media-server stars:>=10",
    ],
}

KNOWN_TOPICS = {
    match.group(1)
    for queries in SEARCH_QUERIES.values()
    for query in queries
    for match in [re.search(r"topic:([a-z0-9-]+)", query)]
    if match
}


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


def parse_cli_timestamp(value):
    parsed = parse_timestamp(value)
    if parsed is None:
        raise argparse.ArgumentTypeError("Use an ISO 8601 UTC timestamp")
    return parsed


def parse_limit(value):
    limit = int(value)
    if not 1 <= limit <= DEFAULT_LIMIT:
        raise argparse.ArgumentTypeError("Limit must be between 1 and 100")
    return limit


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
                .select("github_repo_id,full_name,fetched_at")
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


def count_campaign_inserts(rows, *, start_at, end_at):
    count = 0
    for row in rows:
        fetched_at = parse_timestamp(row.get("fetched_at"))
        if fetched_at is not None and start_at <= fetched_at < end_at:
            count += 1
    return count


def daily_target(now, *, start_at, end_at, remaining):
    if remaining <= 0 or not start_at <= now < end_at:
        return 0

    total_days = max(1, math.ceil((end_at - start_at).total_seconds() / 86400))
    elapsed_days = int((now - start_at).total_seconds() // 86400)
    remaining_days = max(1, total_days - elapsed_days)
    return min(remaining, math.ceil(remaining / remaining_days))


def discover_repositories(
    searcher,
    existing_ids,
    existing_names,
    target,
    *,
    start_at,
    now,
):
    if target <= 0:
        return []

    selected = []
    seen_ids = set(existing_ids)
    seen_names = {name.casefold() for name in existing_names}
    request_count = 0
    day_offset = (now.date() - start_at.date()).days
    categories = list(SEARCH_QUERIES)
    rotation = day_offset % len(categories)
    categories = categories[rotation:] + categories[:rotation]

    for pass_index, category_quota in enumerate((1, target)):
        if len(selected) >= target or request_count >= MAX_SEARCH_REQUESTS:
            break

        sort = "updated" if pass_index == 0 else "stars"
        for category in categories:
            if len(selected) >= target or request_count >= MAX_SEARCH_REQUESTS:
                break

            found_in_pass = 0
            for query in SEARCH_QUERIES[category]:
                if (
                    len(selected) >= target
                    or found_in_pass >= category_quota
                    or request_count >= MAX_SEARCH_REQUESTS
                ):
                    break

                for page in range(1, MAX_PAGES_PER_QUERY + 1):
                    if (
                        len(selected) >= target
                        or found_in_pass >= category_quota
                        or request_count >= MAX_SEARCH_REQUESTS
                    ):
                        break

                    request_count += 1
                    try:
                        items = searcher.search(query, page=page, sort=sort)
                    except RateLimitError:
                        return selected

                    for repo in items:
                        record = normalize_repository(repo, fetched_at=now)
                        if record is None:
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


def run_discovery(*, start_at, end_at, limit, dry_run=False, now=None):
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)

    if not start_at <= now < end_at:
        print("Repository discovery campaign is not active")
        return 0

    try:
        supabase = create_supabase_client()
    except Exception:
        raise DiscoveryError("Supabase server credentials are not configured") from None

    rows = load_existing_repositories(supabase)
    inserted = count_campaign_inserts(rows, start_at=start_at, end_at=end_at)
    remaining = max(0, limit - inserted)
    if remaining == 0:
        print(f"Campaign limit reached: {inserted}/{limit} repositories")
        return 0

    target = daily_target(
        now,
        start_at=start_at,
        end_at=end_at,
        remaining=remaining,
    )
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
        target,
        start_at=start_at,
        now=now,
    )
    records = [record for _, record in selected]

    if dry_run:
        print("Dry run: no database writes")
    elif records:
        try:
            upload_records(records)
        except Exception:
            raise DiscoveryError("Supabase upload failed") from None

    category_counts = Counter(category for category, _ in selected)
    action = "Would add" if dry_run else "Added"
    print(f"{action} {len(records)} repositories; campaign total {inserted + len(records)}/{limit}")
    if category_counts:
        print("Search categories: " + ", ".join(
            f"{category}={count}" for category, count in sorted(category_counts.items())
        ))

    return len(records)


def main():
    parser = argparse.ArgumentParser(
        description="Add up to 100 categorized GitHub repositories during a 15-day campaign"
    )
    parser.add_argument("--start-at", type=parse_cli_timestamp, default=parse_cli_timestamp(DEFAULT_START_AT))
    parser.add_argument("--end-at", type=parse_cli_timestamp, default=parse_cli_timestamp(DEFAULT_END_AT))
    parser.add_argument("--limit", type=parse_limit, default=DEFAULT_LIMIT)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if args.end_at <= args.start_at:
        parser.error("--end-at must be after --start-at")

    try:
        run_discovery(
            start_at=args.start_at,
            end_at=args.end_at,
            limit=args.limit,
            dry_run=args.dry_run,
        )
    except Exception as error:
        message = str(error) if isinstance(error, DiscoveryError) else "Repository discovery failed"
        print(message, file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
