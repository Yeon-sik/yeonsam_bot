from pathlib import Path
import sys
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
BOT_ROOT = ROOT / "bot"
if str(BOT_ROOT) not in sys.path:
    sys.path.insert(0, str(BOT_ROOT))

from cogs.yeonsam import (  # noqa: E402
    GameBrowserView,
    build_game_browser_embed,
    build_game_browser_response,
    build_search_candidates,
    collect_game_browser_image_paths,
    find_search_candidates,
    flatten_category_entries,
    resolve_search_selection,
    select_monster_research_sources,
)
from utils.game_content import load_game_data  # noqa: E402


GAME_NAMES = ("LethalCompany", "REPO")


def get_monster_guide(game_name: str) -> dict:
    data = load_game_data(game_name)
    return next(guide for guide in data["guides"] if guide["id"] == "monsters")


class GameBrowserTests(unittest.TestCase):
    def test_first_run_guide_search_and_steps(self):
        expected = {f"{game}|guides|starter|" for game in GAME_NAMES}
        for query in ("입문", "초보", "첫 판"):
            with self.subTest(query=query):
                self.assertTrue(expected.issubset({item["route"] for item in find_search_candidates(query)}))
        for game, query in (("LethalCompany", "리썰 입문"), ("REPO", "레포 입문")):
            with self.subTest(game=game):
                self.assertEqual(resolve_search_selection(query), (game, "guides", "starter", None))
                data = load_game_data(game)
                guide = next(topic for topic in data["guides"] if topic["id"] == "starter")
                embed, files = build_game_browser_response(game, "guides", "starter")
                self.assertFalse(files)
                self.assertEqual(len(embed.fields), 4 if game == "LethalCompany" else 3)
                self.assertEqual([f.name for f in embed.fields], [g["title"] for g in guide["groups"]])
                for field, group in zip(embed.fields, guide["groups"]):
                    self.assertLessEqual(len(field.value), 1024)
                    for tip in group["items"]:
                        self.assertIn(tip, field.value)
                self.assertLessEqual(len(embed), 6000)
                self.assertIn(data["release"]["version"], embed.footer.text)

    def test_public_build_in_overview_and_detail(self):
        for game_name in GAME_NAMES:
            release = load_game_data(game_name)["release"]
            for section in (None, "overview"):
                embed = build_game_browser_embed(game_name, section)
                with self.subTest(game=game_name, section=section):
                    field = next(field for field in embed.fields if "업데이트" in field.name)
                    self.assertIn(release["version"], field.name)
                    self.assertIn(release["releasedAt"], field.name)
                    self.assertIn(release["verifiedAt"], embed.footer.text)
                    for item in release["highlights"]:
                        self.assertIn(item, field.value)
                    for source in release["sources"]:
                        self.assertIn(source["url"], field.value)
                    self.assertLessEqual(len(embed), 6000)
            embed = build_game_browser_embed(game_name, "guides", "monsters")
            self.assertIn(release["version"], embed.footer.text)
        self.assertIsNone(build_game_browser_embed("PUBG").footer.text)

    def test_missing_image_preserves_release_footer(self):
        with patch("cogs.yeonsam.collect_game_browser_image_paths", return_value=[]):
            embed, files = build_game_browser_response("LethalCompany", "guides", "monsters", "company-monster")
        self.assertFalse(files)
        self.assertIn(load_game_data("LethalCompany")["release"]["version"], embed.footer.text)

    def test_selected_new_item_outside_first_25_remains_visible(self):
        view = GameBrowserView(1, "REPO", "guides", "items", "recharge-orb")
        options = view.entry_options()
        self.assertEqual(view.entry_page, 1)
        self.assertLessEqual(len(options), 25)
        self.assertEqual([option.value for option in options if option.default], ["recharge-orb"])

    def test_paged_entries_reach_every_record_exactly_once(self):
        for game, topic in (("REPO", "items"), ("REPO", "monsters"), ("LethalCompany", "monsters")):
            with self.subTest(game=game, topic=topic):
                first = GameBrowserView(1, game, "guides", topic)
                records = first.topic_entry.get("monsters") or [
                    item for _, item in flatten_category_entries(first.topic_entry)
                ]
                seen = []
                for page in range(first.page_count):
                    view = GameBrowserView(1, game, "guides", topic, entry_page=page)
                    options = view.entry_options()
                    self.assertTrue(0 < len(options) <= 25)
                    seen.extend(option.value for option in options)
                    buttons = {child.label: child for child in view.children if child.row == 4}
                    self.assertLessEqual(len(buttons), 5)
                    self.assertEqual(buttons["이전"].disabled, page == 0)
                    self.assertEqual(buttons["다음"].disabled, page == first.page_count - 1)
                self.assertEqual(seen, [item["id"] for item in records])

    def test_compound_game_search_is_scoped_to_the_selected_game(self):
        for query, game in (("리썰 컴퍼니", "LethalCompany"), ("썬더스토어", "Thunderstore"), ("레포", "REPO")):
            self.assertEqual(resolve_search_selection(query), (game, None, None, None))
        self.assertEqual(resolve_search_selection("레포   포니"), ("REPO", "guides", "monsters", "pony"))
        self.assertEqual(resolve_search_selection("리썰 컴퍼니 거미"), ("LethalCompany", "guides", "monsters", "bunker-spider"))
        self.assertEqual(find_search_candidates("리썰 컴퍼니 포니"), [])

    def test_repo_record_notes_are_visible(self):
        checked = 0
        for guide in load_game_data("REPO")["guides"]:
            for _, item in flatten_category_entries(guide):
                for key in ("versionNote", "caution"):
                    if item.get(key):
                        embed = build_game_browser_embed("REPO", "guides", guide["id"], item["id"])
                        self.assertIn(item[key], [field.value for field in embed.fields])
                        self.assertLessEqual(len(embed), 6000)
                        checked += 1
        self.assertGreaterEqual(checked, 16)

    def test_search_index_contains_every_monster(self):
        candidate_routes = {str(candidate["route"]) for candidate in build_search_candidates()}

        for game_name in GAME_NAMES:
            for monster in get_monster_guide(game_name)["monsters"]:
                with self.subTest(game=game_name, monster=monster["id"]):
                    expected_route = f"{game_name}|guides|monsters|{monster['id']}"
                    self.assertIn(expected_route, candidate_routes)

    def test_selected_monster_outside_first_25_remains_visible(self):
        view = GameBrowserView(
            user_id=1,
            game="LethalCompany",
            section="guides",
            topic="monsters",
            entry="company-monster",
        )

        selected_options = [option.value for option in view.entry_options() if option.default]
        self.assertEqual(selected_options, ["company-monster"])

    def test_monster_embeds_stay_within_discord_limits(self):
        for game_name in GAME_NAMES:
            for monster in get_monster_guide(game_name)["monsters"]:
                embed = build_game_browser_embed(
                    game=game_name,
                    section="guides",
                    topic="monsters",
                    entry=monster["id"],
                )
                field_values = [str(field.value) for field in embed.fields]
                total_length = (
                    len(embed.title or "")
                    + len(embed.description or "")
                    + sum(len(field.name) + len(value) for field, value in zip(embed.fields, field_values))
                )

                with self.subTest(game=game_name, monster=monster["id"]):
                    self.assertLessEqual(len(embed.fields), 25)
                    self.assertTrue(all(len(value) <= 1024 for value in field_values))
                    self.assertLessEqual(total_length + len(embed.footer.text or ""), 6000)

    def test_compact_sources_include_official_data_and_practical_guides(self):
        for game_name in GAME_NAMES:
            research = get_monster_guide(game_name)["research"]
            selected = select_monster_research_sources(research["sources"])
            selected_types = [str(source.get("type", "")) for source in selected]

            with self.subTest(game=game_name):
                self.assertTrue(any(source_type == "official" for source_type in selected_types))
                self.assertTrue(
                    any("wiki" in source_type or "community-data" in source_type for source_type in selected_types)
                )
                self.assertTrue(any("practical" in source_type for source_type in selected_types))

    def test_item_and_mod_images_are_available_to_discord_records(self):
        cases = (
            ("LethalCompany", "items", "shovel", ".webp"),
            ("LethalCompany", "mods", "lckr", ".png"),
            ("REPO", "items", "gun", ".webp"),
            ("REPO", "mods", "repolib", ".png"),
        )

        for game_name, topic, entry, suffix in cases:
            image_paths = collect_game_browser_image_paths(
                game=game_name,
                section="guides",
                topic=topic,
                entry=entry,
            )
            with self.subTest(game=game_name, topic=topic, entry=entry):
                self.assertEqual(len(image_paths), 1)
                self.assertTrue(image_paths[0].is_file())
                self.assertEqual(image_paths[0].suffix.lower(), suffix)

        for game_name in GAME_NAMES:
            for topic in ("items", "mods"):
                image_paths = collect_game_browser_image_paths(
                    game=game_name,
                    section="guides",
                    topic=topic,
                )
                with self.subTest(game=game_name, topic=topic, mode="overview"):
                    self.assertGreater(len(image_paths), 0)
                    self.assertLessEqual(len(image_paths), 10)
                    self.assertTrue(all(path.is_file() for path in image_paths))


if __name__ == "__main__":
    unittest.main()
