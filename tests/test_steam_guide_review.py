from datetime import datetime
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import review_steam_guides as review  # noqa: E402


def announcement(article_id, iso="2026-10-31T15:00:00+00:00", title="Patch notes"):
    return review.PatchArticle(
        str(article_id), title,
        f"https://store.steampowered.com/news/externalpost/steam_community_announcements/{article_id}",
        "", int(datetime.fromisoformat(iso).timestamp()), "Developer"
    )


class SteamGuideReviewTests(unittest.TestCase):
    def setUp(self):
        self.game = {
            "name": "Example",
            "release": {
                "version": "v2",
                "verifiedAt": "2026-11-01",
                "sources": [{"url": "https://store.steampowered.com/news/app/42/view/2"}],
            },
        }

    def test_uses_korean_day_including_new_posts_on_check_date(self):
        articles = [
            announcement(1, "2026-10-31T14:59:59+00:00", "Older"),
            announcement(2, title="Already linked"),
            announcement(3),
            announcement(3),
        ]
        report = "\n".join(review.review_game(self.game, 42, articles))
        self.assertIn("2026-11-01 00:00", report)
        self.assertIn("검토 대상 1건", report)
        self.assertNotIn("Older", report)
        self.assertNotIn("Already linked", report)
        self.assertEqual(report.count("Patch notes"), 1)
        self.assertIn(articles[-1].url, report)

    def test_untrusted_announcement_cannot_inject_a_link_or_section(self):
        article = review.PatchArticle("123", "Title`\n## bad", "https://invalid.example/x", "", 1850000000, "")
        report = "\n".join(review.review_game(self.game, 42, [article]))
        self.assertNotIn("invalid.example", report)
        self.assertNotIn("\n## bad", report)
        self.assertIn("(https://store.steampowered.com/news/app/42)", report)

    def test_configured_sources_and_guides_and_partial_failure(self):
        path = Path(self.enterContext(tempfile.TemporaryDirectory())) / "summary.md"
        self.enterContext(patch.dict(os.environ, GITHUB_STEP_SUMMARY=str(path)))
        self.enterContext(patch.object(sys, "stderr", io.StringIO()))
        self.enterContext(patch.object(review, "fetch_patch_articles", side_effect=[
            review.PatchFeedError("Test failure"), [announcement(3, "2024-01-01T00:00:00+00:00")]
        ]))
        self.assertEqual(review.main(), 1)
        output = path.read_text(encoding="utf-8")
        self.assertIn("조회 실패", output)
        self.assertIn("새 검토 대상이 없습니다", output)

    def test_empty_feed_is_a_failure(self):
        with self.assertRaises(ValueError):
            review.review_game(self.game, 42, [])

    def test_recent_announcement_limit_is_visible(self):
        rows = review.review_game(self.game, 42, [announcement(i) for i in range(10)])
        self.assertIn("최근 10건", rows[-1])
