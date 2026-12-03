import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

from scripts import discover_repositories as discovery
from upload_to_supabase import upload_records


UTC = timezone.utc
START = datetime(2026, 11, 29, tzinfo=UTC)
END = datetime(2026, 12, 14, tzinfo=UTC)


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
        "stargazers_count": 42,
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
        self.assertEqual(record["stars"], 42)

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


class CampaignTests(unittest.TestCase):
    def test_daily_budget_reaches_exactly_100_over_15_days(self):
        inserted = 0
        targets = []

        for day in range(15):
            now = START + timedelta(days=day, hours=6)
            target = discovery.daily_target(
                now,
                start_at=START,
                end_at=END,
                remaining=100 - inserted,
            )
            targets.append(target)
            inserted += target

        self.assertEqual(inserted, 100)
        self.assertLessEqual(max(targets), 8)

    def test_campaign_is_inactive_outside_window(self):
        self.assertEqual(
            discovery.daily_target(
                END,
                start_at=START,
                end_at=END,
                remaining=100,
            ),
            0,
        )
        self.assertEqual(
            discovery.daily_target(
                START - timedelta(seconds=1),
                start_at=START,
                end_at=END,
                remaining=100,
            ),
            0,
        )

    def test_campaign_count_uses_fetched_at_boundaries(self):
        rows = [
            {"fetched_at": "2026-11-28T23:59:59Z"},
            {"fetched_at": "2026-11-29T00:00:00Z"},
            {"fetched_at": "2026-12-13T23:59:59Z"},
            {"fetched_at": "2026-12-14T00:00:00Z"},
            {"fetched_at": None},
        ]
        self.assertEqual(
            discovery.count_campaign_inserts(rows, start_at=START, end_at=END),
            2,
        )

    @patch.object(discovery, "create_supabase_client")
    def test_inactive_campaign_does_not_connect_to_database(self, create_client):
        self.assertEqual(
            discovery.run_discovery(
                start_at=START,
                end_at=END,
                limit=100,
                now=END,
            ),
            0,
        )
        create_client.assert_not_called()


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
            start_at=START,
            now=START + timedelta(days=7, hours=6),
        )

        self.assertEqual(len(selected), 2)
        self.assertEqual(
            [record["github_repo_id"] for _, record in selected],
            [3, 4],
        )
        self.assertEqual(len(searcher.requests), 2)
        self.assertIn("topic:video-editing", searcher.requests[0][0])
        self.assertIn("topic:video-streaming", searcher.requests[1][0])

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
            start_at=START,
            now=START,
        )

        self.assertEqual(len(selected), 2)
        self.assertEqual(len(searcher.requests), 2)


if __name__ == "__main__":
    unittest.main()
