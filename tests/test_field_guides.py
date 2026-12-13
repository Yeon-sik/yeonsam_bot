from datetime import date
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bot"))

from cogs.yeonsam import build_game_browser_embed, resolve_search_selection  # noqa: E402
from utils.game_content import load_game_data  # noqa: E402


def guide(game, topic):
    return next(item for item in load_game_data(game)["guides"] if item["id"] == topic)


def records(topic):
    return [entry for group in topic["groups"] for entry in group["entries"]]


class FieldGuideTests(unittest.TestCase):
    def test_history_starts_with_current_release_and_keeps_sources(self):
        for game in ("LethalCompany", "REPO"):
            with self.subTest(game=game):
                release = load_game_data(game)["release"]
                history = release["history"]
                self.assertGreaterEqual(len(history), 2)
                for key in ("version", "releasedAt"):
                    self.assertEqual(history[0][key], release[key])
                dates = [date.fromisoformat(row["releasedAt"]) for row in history]
                self.assertEqual(dates, sorted(dates, reverse=True))
                self.assertEqual(len(history), len({row["version"] for row in history}))
                for patch in history:
                    self.assertTrue(patch["summary"].strip())
                    self.assertEqual(urlsplit(patch["url"]).scheme, "https")

    def test_map_and_company_image_pages_have_credits(self):
        credits = (ROOT / "guides/site-assets.md").read_text(encoding="utf-8")
        moons = records(guide("LethalCompany", "maps"))
        monsters = guide("LethalCompany", "monsters")["monsters"]
        jeb = next(entry for entry in monsters if entry["id"] == "company-monster")
        for entry in [*moons, jeb]:
            with self.subTest(entry=entry["id"]):
                self.assertTrue(entry["imagePage"].startswith("https://lethal-company.fandom.com/wiki/File:"))
                self.assertIn(entry["imagePage"], credits)

    def test_commands_and_weather_are_searchable_separately(self):
        topic = guide("LethalCompany", "terminal")
        groups = {group["id"]: group["entries"] for group in topic["groups"]}
        self.assertTrue(all(item["terminalCommand"] for item in groups["commands"]))
        self.assertEqual(
            {item["id"] for item in groups["weather"]},
            {"rainy", "stormy", "foggy", "flooded", "eclipsed"},
        )
        self.assertEqual(resolve_search_selection("일식"), ("LethalCompany", "guides", "terminal", "eclipsed"))
        self.assertEqual(resolve_search_selection("오르골"), ("REPO", "guides", "valuables", "music-box"))

    def test_valuables_distinguish_price_change_from_measured_value(self):
        items = {entry["id"]: entry for entry in records(guide("REPO", "valuables"))}
        self.assertEqual(items["music-box"]["priceRange"], "$3,500~$4,500")
        for item in items.values():
            with self.subTest(item=item["id"]):
                self.assertTrue(item["sources"])
                stats = {stat["label"]: stat["value"] for stat in item["stats"]}
                if "priceRange" in item:
                    self.assertGreater(float(stats["질량"]), 0)
                else:
                    self.assertIn(stats["v0.5.2"], {"가격 상향", "가격 하향"})

    def test_new_records_render_both_description_and_web_route_in_bot(self):
        for game, topic_id in (("LethalCompany", "terminal"), ("REPO", "valuables")):
            topic = guide(game, topic_id)
            self.assertEqual(topic["display"], "media")
            for entry in records(topic):
                with self.subTest(game=game, entry=entry["id"]):
                    embed = build_game_browser_embed(game, "guides", topic_id, entry["id"])
                    values = "\n".join(field.value for field in embed.fields)
                    self.assertIn(entry["description"], values)
                    self.assertIn(f"#{topic_id}-{entry['id']}", values)
                    self.assertLessEqual(len(embed), 6000)
