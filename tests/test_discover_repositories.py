import unittest
from collections import Counter
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from scripts import discover_repositories as discovery
from upload_to_supabase import upload_records


UTC = timezone.utc
START = datetime(2026, 11, 29, tzinfo=UTC)


def repository(repo_id, full_name, *, topics=None, homepage="https://example.com"):
    return {
        "id": repo_id,
        "full_name": full_name,
        "name": full_name.split("/")[1],
        "description": "  A\nplain text description.  ",
        "html_url": f"https://github.com/{full_name}",
        "homepage": homepage,
        "license": {"spdx_id": "MIT"},
        "language": "Python",
        "topics": topics or ["music"],
        "stargazers_count": 1500,
        "forks_count": 4,
        "open_issues_count": 2,
        "created_at": "2025-01-01T00:00:00Z",
        "pushed_at": "2026-11-01T00:00:00Z",
    }


class FakeSearcher:
    def __init__(self, items):
        self.items = items
        self.requests = []

    def search(self, query, *, page, sort):
        self.requests.append((query, page, sort))
        return self.items


class TopicFilteringSearcher(FakeSearcher):
    def __init__(self, items, blocked_topics):
        super().__init__(items)
        self.blocked_topics = blocked_topics

    def search(self, query, *, page, sort):
        self.requests.append((query, page, sort))
        if any(f"topic:{topic} " in query for topic in self.blocked_topics):
            return []
        return self.items


class FakeSupabase:
    def __init__(self, error=None):
        self.error = error
        self.calls = 0

    def table(self, name):
        return self

    def upsert(self, records, *, on_conflict):
        return self

    def execute(self):
        self.calls += 1
        return SimpleNamespace(error=self.error, data=[])


class RepositoryNormalizationTests(unittest.TestCase):
    def test_normalizes_record_and_rejects_insecure_homepage(self):
        record = discovery.normalize_repository(
            repository(1, "owner/music", homepage="http://example.com"),
            fetched_at=START,
        )

        self.assertIsNotNone(record)
        self.assertIsNone(record["homepage"])
        self.assertEqual(record["description"], "A plain text description.")
        self.assertEqual(record["topics"], ["music"])
        self.assertEqual(record["stars"], 1500)

    def test_rejects_malformed_https_urls(self):
        self.assertIsNone(discovery.normalize_https_url("https://example.com:abc"))
        self.assertIsNone(discovery.normalize_https_url("https://exa mple.com"))

    def test_rejects_non_github_or_non_https_repository_urls(self):
        insecure = repository(1, "owner/music")
        insecure["html_url"] = "javascript:alert(1)"
        self.assertIsNone(discovery.normalize_repository(insecure, fetched_at=START))

        wrong_host = repository(2, "owner/music")
        wrong_host["html_url"] = "https://example.com/owner/music"
        self.assertIsNone(discovery.normalize_repository(wrong_host, fetched_at=START))

    def test_rejects_repositories_without_known_category_topics(self):
        record = discovery.normalize_repository(
            repository(1, "owner/unknown", topics=["unrelated"]),
            fetched_at=START,
        )
        self.assertIsNone(record)


class RunDiscoveryTests(unittest.TestCase):
    def test_run_adds_at_most_limit_and_persists_category(self):
        items = [
            repository(repo_id, f"owner/repo-{repo_id}")
            for repo_id in range(1, 21)
        ]
        searcher = FakeSearcher(items)

        with (
            patch.object(discovery, "create_supabase_client", return_value=object()),
            patch.object(discovery, "load_existing_repositories", return_value=[]),
            patch.object(discovery, "GitHubSearcher", return_value=searcher),
            patch.object(discovery, "upload_records") as upload,
        ):
            count = discovery.run_discovery(
                limit=10,
                min_stars=1000,
                now=START,
            )

        self.assertEqual(count, 10)
        records = upload.call_args[0][0]
        self.assertEqual(len(records), 10)
        self.assertTrue(all(record["category"] in discovery.SEARCH_QUERIES for record in records))

        categories = Counter(record["category"] for record in records)
        self.assertEqual(set(categories), set(discovery.SEARCH_QUERIES))
        self.assertEqual(max(categories.values()), 2)

    def test_per_category_parameter_controls_first_pass(self):
        items = [
            repository(repo_id, f"owner/repo-{repo_id}")
            for repo_id in range(1, 21)
        ]
        searcher = FakeSearcher(items)

        with (
            patch.object(discovery, "create_supabase_client", return_value=object()),
            patch.object(discovery, "load_existing_repositories", return_value=[]),
            patch.object(discovery, "GitHubSearcher", return_value=searcher),
            patch.object(discovery, "upload_records") as upload,
        ):
            count = discovery.run_discovery(
                limit=10,
                min_stars=1000,
                per_category=2,
                now=START,
            )

        self.assertEqual(count, 10)
        records = upload.call_args[0][0]
        categories = Counter(record["category"] for record in records)
        self.assertEqual(len(categories), 5)
        self.assertEqual(set(categories.values()), {2})

    def test_dry_run_does_not_upload(self):
        searcher = FakeSearcher([repository(1, "owner/repo")])

        with (
            patch.object(discovery, "create_supabase_client", return_value=object()),
            patch.object(discovery, "load_existing_repositories", return_value=[]),
            patch.object(discovery, "GitHubSearcher", return_value=searcher),
            patch.object(discovery, "upload_records") as upload,
        ):
            count = discovery.run_discovery(
                limit=10,
                min_stars=1000,
                dry_run=True,
                now=START,
            )

        self.assertEqual(count, 1)
        upload.assert_not_called()


class UploadTests(unittest.TestCase):
    @patch("upload_to_supabase.create_supabase_client")
    def test_dry_run_does_not_create_database_client(self, create_client):
        self.assertEqual(upload_records([{}], dry_run=True), 1)
        create_client.assert_not_called()

    @patch("upload_to_supabase.create_supabase_client")
    def test_supabase_error_response_is_retried_without_leaking_details(self, create_client):
        client = FakeSupabase(error="sensitive database detail")
        create_client.return_value = client

        with patch("upload_to_supabase.time.sleep"), self.assertRaises(RuntimeError) as raised:
            upload_records([{"github_repo_id": 1}])

        self.assertEqual(client.calls, 3)
        self.assertEqual(str(raised.exception), "Supabase upload failed")
        self.assertIsNone(raised.exception.__cause__)


class DiscoveryTests(unittest.TestCase):
    def test_deduplicates_ids_and_names_and_rotates_categories(self):
        items = [
            repository(1, "owner/already-stored"),
            repository(2, "Owner/Already-Named"),
            repository(3, "owner/new-music"),
            repository(4, "owner/new-video", topics=["video-streaming"]),
        ]
        searcher = FakeSearcher(items)

        selected = discovery.discover_repositories(
            searcher,
            {1},
            {"owner/already-named"},
            2,
            min_stars=1000,
            now=datetime(2026, 12, 6, 6, tzinfo=UTC),
        )

        self.assertEqual(len(selected), 2)
        self.assertEqual(
            [record["github_repo_id"] for _, record in selected],
            [3, 4],
        )
        self.assertEqual(len(searcher.requests), 2)
        self.assertTrue(
            all("is:public" in request[0] for request in searcher.requests)
        )
        self.assertTrue(
            all("stars:>=1000" in request[0] for request in searcher.requests)
        )

    def test_stops_at_target_and_skips_duplicate_results(self):
        searcher = FakeSearcher([
            repository(1, "owner/one"),
            repository(1, "owner/one"),
            repository(2, "owner/two"),
            repository(3, "owner/three"),
        ])

        selected = discovery.discover_repositories(
            searcher,
            set(),
            set(),
            2,
            min_stars=1000,
            now=START,
        )

        self.assertEqual(len(selected), 2)
        self.assertEqual(len(searcher.requests), 2)

    def test_queries_require_public_high_star_repositories(self):
        searcher = FakeSearcher([repository(1, "owner/music")])

        discovery.discover_repositories(
            searcher,
            set(),
            set(),
            1,
            min_stars=1500,
            now=START,
        )

        query = searcher.requests[0][0]
        self.assertRegex(query, r"^topic:[a-z0-9-]+ ")
        self.assertIn("is:public", query)
        self.assertIn("stars:>=1500", query)
        self.assertIn("fork:false", query)
        self.assertIn("archived:false", query)

    def test_skips_repositories_below_min_stars(self):
        low_star = repository(1, "owner/low-star")
        low_star["stargazers_count"] = 999
        searcher = FakeSearcher([
            low_star,
            repository(2, "owner/high-star"),
        ])

        selected = discovery.discover_repositories(
            searcher,
            set(),
            set(),
            1,
            min_stars=1000,
            now=START,
        )

        self.assertEqual(
            [record["github_repo_id"] for _, record in selected],
            [2],
        )

    def test_skips_exhausted_category_and_fills_from_others(self):
        items = [
            repository(repo_id, f"owner/repo-{repo_id}")
            for repo_id in range(1, 21)
        ]
        searcher = TopicFilteringSearcher(
            items,
            {"video-streaming", "live-streaming", "media-server"},
        )

        selected = discovery.discover_repositories(
            searcher,
            set(),
            set(),
            10,
            min_stars=1000,
            now=START,
            per_category=1,
        )

        categories = [category for category, _ in selected]
        self.assertEqual(len(selected), 10)
        self.assertNotIn("video", categories)


if __name__ == "__main__":
    unittest.main()
