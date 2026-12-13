from pathlib import Path
import asyncio
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

import discord
from discord.ext import commands

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bot"))
from cogs.guide_tools import (
    BookmarkView,
    GuideTools,
    PartyView,
    beginner_tip,
    comparison_embed,
    monster_options,
    release_embed,
)
from cogs.yeonsam import GameBrowserView, Yeonsam, build_game_browser_embed, random_game_embed
from utils import storage
from utils.game_content import COOP_GAMES, load_game_data


def make_interaction(user_id):
    return SimpleNamespace(
        user=SimpleNamespace(id=user_id), response=AsyncMock(), followup=AsyncMock(),
        edit_original_response=AsyncMock(),
    )


class GuideToolsTests(unittest.IsolatedAsyncioTestCase):
    async def test_command_schema_and_autocomplete(self):
        async with commands.Bot(command_prefix="!", intents=discord.Intents.none()) as bot:
            await bot.add_cog(Yeonsam(bot))
            await bot.add_cog(GuideTools(bot))
            schema = {cmd.name: cmd.to_dict(bot.tree) for cmd in bot.tree.get_commands()}
            self.assertTrue({"비교", "오늘의팁", "패치노트", "봇상태", "모집", "즐겨찾기"} <= schema.keys())
            self.assertEqual([opt["name"] for opt in schema["랜덤"]["options"]], ["시작", "끝", "개수", "종류"])
            options = await GuideTools(bot).monster_autocomplete(
                SimpleNamespace(namespace=SimpleNamespace(게임="REPO")), "포니"
            )
            self.assertEqual(options[0].value, "pony")
            self.assertEqual(monster_options("LethalCompany", "포니"), [])
            self.assertLessEqual(len(monster_options("REPO", "")), 25)

    def test_compare_uses_current_guide_data(self):
        for game in COOP_GAMES:
            data = load_game_data(game)
            monsters = next(g for g in data["guides"] if g["id"] == "monsters")["monsters"]
            for first, second in zip(monsters, monsters[1:]):
                embed = comparison_embed(game, first["id"], second["name"])
                self.assertLessEqual(len(embed), 6000)
                self.assertEqual(len(embed.fields), 2)
                for field, monster in zip(embed.fields, (first, second)):
                    self.assertLessEqual(len(field.value), 1024)
                    self.assertIn(f"#monster-{monster['id']}", field.value)
                    self.assertIn(monster.get("health") or "자료 없음", field.value)
            with self.assertRaises(ValueError):
                comparison_embed(game, first["id"], first["name"])
            with self.assertRaises(ValueError):
                comparison_embed(game, first["id"], "없는 항목")
            self.assertIn(data["release"]["version"], release_embed(game).title)
            self.assertIn(data["release"]["verifiedAt"], release_embed(game).footer.text)
            self.assertIn("#starter", beginner_tip(game).url)
            self.assertIn(data["name"], random_game_embed(game).title)
        self.assertIn("오늘 할 게임", random_game_embed("game").title)

    async def test_browser_next_select_and_previous(self):
        first = GameBrowserView(1, "REPO", "guides", "items")
        interaction = make_interaction(1)
        await next(item for item in first.children if getattr(item, "label", "") == "다음").callback(interaction)
        second = interaction.response.edit_message.await_args.kwargs["view"]
        self.assertEqual(second.entry_page, 1)
        select = next(child for child in second.children if child.row == 3)
        select._values = [select.options[-1].value]
        await select.callback(interaction)
        selected = interaction.response.edit_message.await_args.kwargs["view"]
        self.assertEqual(selected.entry, select.options[-1].value)
        self.assertEqual(selected.entry_page, 1)
        await next(item for item in selected.children if getattr(item, "label", "") == "이전").callback(interaction)
        previous = interaction.response.edit_message.await_args.kwargs["view"]
        self.assertEqual(previous.entry_page, 0)
        self.assertIsNone(previous.entry)

    async def test_party_capacity_owner_and_expiry(self):
        party = PartyView(123, "REPO", 2)
        host, member, other = (make_interaction(i) for i in (123, 456, 789))
        await asyncio.gather(party.join.callback(member), party.join.callback(other))
        self.assertEqual(party.members, [123, 456])
        self.assertTrue(party.join.disabled)
        self.assertTrue(other.response.send_message.await_args.kwargs["ephemeral"])
        await party.close.callback(other)
        await party.leave.callback(host)
        self.assertFalse(party.is_finished())
        self.assertEqual(party.members, [123, 456])
        await party.leave.callback(member)
        self.assertFalse(party.join.disabled)
        await party.close.callback(host)
        self.assertTrue(party.is_finished())
        self.assertIsNone(host.response.edit_message.await_args.kwargs["view"])
        expired = PartyView(123, "LethalCompany", 4)
        expired.message = AsyncMock()
        await expired.on_timeout()
        self.assertIsNone(expired.message.edit.await_args.kwargs["view"])

    def test_external_image_links_in_details(self):
        data = load_game_data("LethalCompany")
        guides = {guide["id"]: guide for guide in data["guides"]}
        records = [("maps", item) for group in guides["maps"]["groups"] for item in group["entries"] if item.get("interiors")]
        records.extend(("monsters", item) for item in guides["monsters"]["monsters"] if item["id"] == "company-monster")
        self.assertGreaterEqual(len(records), 12)
        for topic, entry in records:
            embed = build_game_browser_embed(data["slug"], "guides", topic, entry["id"])
            self.assertIn(entry["imagePage"], [f.value for f in embed.fields])

    def test_terminal_and_valuables_guide_links(self):
        for game, topic, entry in (("LethalCompany", "terminal", "moons"), ("REPO", "valuables", "music-box")):
            embed = build_game_browser_embed(game, "guides", topic, entry)
            self.assertTrue(any(f"#{topic}-{entry}" in field.value for field in embed.fields))


class BookmarksTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        isolated = patch.multiple(
            storage, DATA_DIR=root, DB_FILE=root / "bookmarks.sqlite3",
            LEGACY_FILE=root / "guild_config.json", _INITIALIZED=False,
        )
        isolated.start()
        self.addCleanup(isolated.stop)

    def test_capacity_duplicates_and_user_isolation(self):
        for i in range(storage.BOOKMARK_LIMIT):
            self.assertTrue(storage.save_bookmark(1, str(i)))
        self.assertFalse(storage.save_bookmark(1, "extra"))
        self.assertTrue(storage.save_bookmark(2, "0"))
        self.assertFalse(storage.save_bookmark(2, "0"))
        self.assertEqual(storage.remove_bookmarks(1, route="0"), 1)
        self.assertTrue(storage.save_bookmark(1, "extra"))
        self.assertEqual(storage.remove_bookmarks(1, route=None), storage.BOOKMARK_LIMIT)
        self.assertEqual(storage.list_bookmarks(2), ["0"])

    async def test_save_open_remove_and_confirm_clear(self):
        view = GameBrowserView(42, "REPO", "guides", "monsters", "pony")
        interaction = make_interaction(42)
        save = next(btn for btn in view.children if getattr(btn, "label", "") == "저장")
        await save.callback(interaction)
        self.assertEqual(storage.list_bookmarks(42), ["REPO|guides|monsters|pony"])
        favorites = BookmarkView(storage.list_bookmarks(42))
        for row in (0, 1):
            select = next(child for child in favorites.children if child.row == row)
            select._values = ["0"]
            await select.callback(interaction)
            if row == 0:
                response = interaction.response.send_message.await_args.kwargs
                self.assertTrue(response["ephemeral"])
                self.assertEqual(response["view"].entry, "pony")
                for file in response["files"]:
                    file.close()
        self.assertEqual(storage.list_bookmarks(42), [])
        await save.callback(interaction)
        await favorites.confirm.callback(interaction)
        confirm = interaction.response.edit_message.await_args.kwargs["view"]
        self.assertEqual(len(storage.list_bookmarks(42)), 1)
        await confirm.clear.callback(interaction)
        self.assertEqual(storage.list_bookmarks(42), [])
