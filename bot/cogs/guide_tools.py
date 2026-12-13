"""연삼이 공략을 활용하는 개인 도구와 채널별 게임 모집."""

import asyncio
import math
import random
import time

import discord
from discord import app_commands
from discord.ext import commands

from cogs.yeonsam import (
    GameBrowserView,
    build_entry_sources_field_value,
    build_game_page_link,
    build_monster_guide_link,
    build_search_candidates,
    clamp_field_value,
    monster_category_label,
    normalize_text,
    parse_search_route,
    resolve_selected_monster,
    resolve_topic_entry,
    score_search_candidate,
    shorten_text,
)
from utils.game_content import COOP_GAMES, load_game_data
from utils.storage import BOOKMARK_LIMIT, list_bookmarks, remove_bookmarks


GAME_CHOICES = [
    app_commands.Choice(name=load_game_data(game)["name"], value=game) for game in COOP_GAMES
]


def monster_options(game: str, query: str) -> list[app_commands.Choice[str]]:
    if game not in COOP_GAMES:
        return []
    guide = resolve_topic_entry(load_game_data(game)["guides"], "monsters")
    matches = []
    for monster in guide["monsters"]:
        label = f"{monster.get('nameKr') or monster['name']} · {monster['name']}"
        score = score_search_candidate({
            "choice_name": label,
            "keywords": [normalize_text(monster.get(key)) for key in ("id", "nameKr", "name")],
        }, query)
        if score is not None:
            matches.append((score, label, monster["id"]))
    return [
        app_commands.Choice(name=shorten_text(name), value=value)
        for _, name, value in sorted(matches)[:25]
    ]


def comparison_embed(game: str, first: str, second: str) -> discord.Embed:
    data = load_game_data(game)
    guide = resolve_topic_entry(data["guides"], "monsters")
    pair = [resolve_selected_monster(guide["monsters"], value) for value in (first, second)]
    if None in pair:
        raise ValueError("게임을 먼저 선택하고, 자동완성에서 두 몬스터의 이름을 골라 주세요.")
    if pair[0]["id"] == pair[1]["id"]:
        raise ValueError("서로 다른 몬스터를 선택해 주세요.")
    embed = discord.Embed(title=f"{data['name']} · 몬스터 비교", color=0xFF00FF)
    for monster in pair:
        details = [
            f"**분류** {monster_category_label(monster)}",
            f"**체력** {monster.get('health') or '자료 없음'}",
        ]
        for key, title in (("threatLevel", "위협도"), ("spawn", "출현"), ("detection", "감지"), ("damage", "피해")):
            if monster.get(key):
                details.append(f"**{title}** {monster[key]}")
        url = build_monster_guide_link(data, monster["id"])
        embed.add_field(
            name=monster.get("nameKr") or monster["name"],
            value=clamp_field_value("\n".join(details), 850) + f"\n[상세 공략]({url})",
            inline=True,
        )
    checked = guide.get("research", {}).get("verifiedAt")
    if checked:
        embed.set_footer(text=f"몬스터 공략 확인일 {checked} · 세부 수치의 조사 시점은 항목별로 달라요.")
    return embed


def beginner_tip(game: str) -> discord.Embed:
    data = load_game_data(game)
    guide = resolve_topic_entry(data["guides"], "starter")
    group = random.choice(guide["groups"])
    return discord.Embed(
        title=f"{data['name']} · {group['title']}",
        description=random.choice(group["items"]),
        url=build_game_page_link(data) + "#starter",
        color=0xFF00FF,
    )


def release_embed(game: str) -> discord.Embed:
    data = load_game_data(game)
    release = data["release"]
    embed = discord.Embed(
        title=f"{data['name']} · {release['version']}",
        description="\n".join(f"- {item}" for item in release["highlights"]),
        url=build_game_page_link(data),
        color=0xFF00FF,
    )
    sources = build_entry_sources_field_value(release)
    if sources:
        embed.add_field(name="업데이트 출처", value=sources)
    embed.set_footer(text=f"배포일 {release['releasedAt']} · 공략 반영 확인일 {release['verifiedAt']}")
    return embed


class BookmarkSelect(discord.ui.Select):
    def __init__(self, routes: list[str], labels: dict[str, str], *, delete: bool):
        self.routes = routes
        self.delete = delete
        super().__init__(
            placeholder="삭제할 공략 선택" if delete else "저장한 공략 열기",
            options=[
                discord.SelectOption(label=labels.get(route, "현재 제공되지 않는 공략"), value=str(i))
                for i, route in enumerate(routes)
            ],
            row=1 if delete else 0,
        )

    async def callback(self, interaction: discord.Interaction):
        route = self.routes[int(self.values[0])]
        if self.delete:
            await interaction.response.defer()
            await asyncio.to_thread(remove_bookmarks, interaction.user.id, route=route)
            await show_bookmarks(interaction, refresh=True)
            return
        saved = await asyncio.to_thread(list_bookmarks, interaction.user.id)
        if route not in saved or not any(c["route"] == route for c in build_search_candidates()):
            await interaction.response.send_message("삭제됐거나 현재 제공되지 않는 공략이에요.", ephemeral=True)
            return
        view = GameBrowserView(interaction.user.id, *parse_search_route(route))
        embed, files = view.build_response()
        await interaction.response.send_message(embed=embed, files=files, view=view, ephemeral=True)


class BookmarkView(discord.ui.View):
    def __init__(self, routes: list[str]):
        super().__init__(timeout=300)
        labels = {item["route"]: item["choice_name"] for item in build_search_candidates()}
        for delete in (False, True):
            self.add_item(BookmarkSelect(routes, labels, delete=delete))

    @discord.ui.button(label="전체 비우기", style=discord.ButtonStyle.danger, row=2)
    async def confirm(self, interaction: discord.Interaction, button: discord.ui.Button):
        await interaction.response.edit_message(
            content="내 즐겨찾기를 모두 삭제할까요? 삭제 후에는 되돌릴 수 없어요.",
            view=ConfirmClearView(timeout=60),
        )


class ConfirmClearView(discord.ui.View):
    @discord.ui.button(label="전체 삭제", style=discord.ButtonStyle.danger)
    async def clear(self, interaction: discord.Interaction, button: discord.ui.Button):
        await interaction.response.defer()
        await asyncio.to_thread(remove_bookmarks, interaction.user.id, route=None)
        await show_bookmarks(interaction, refresh=True)

    @discord.ui.button(label="취소")
    async def cancel(self, interaction: discord.Interaction, button: discord.ui.Button):
        await interaction.response.defer()
        await show_bookmarks(interaction, refresh=True)


async def show_bookmarks(interaction: discord.Interaction, *, refresh: bool = False):
    routes = await asyncio.to_thread(list_bookmarks, interaction.user.id)
    text = f"**내 즐겨찾기 · {len(routes)}/{BOOKMARK_LIMIT}**\n`/도움`에서 항목을 선택한 뒤 저장하세요."
    if refresh:
        await interaction.edit_original_response(content=text, view=BookmarkView(routes) if routes else None)
    elif routes:
        await interaction.response.send_message(text, view=BookmarkView(routes), ephemeral=True)
    else:
        await interaction.response.send_message(text, ephemeral=True)


class PartyView(discord.ui.View):
    """참여자 정보는 버튼이 활성화된 동안 메모리에만 보관합니다."""

    def __init__(self, host_id: int, game: str, capacity: int):
        super().__init__(timeout=600)
        self.name = load_game_data(game)["name"]
        self.members = [host_id]
        self.capacity = capacity
        self.message = None
        self.lock = asyncio.Lock()

    def embed(self, *, closed: bool = False) -> discord.Embed:
        title = "모집 마감" if closed else "함께할 사람 모집 중"
        embed = discord.Embed(
            title=f"{self.name} · {title}",
            description=f"모집자 <@{self.members[0]}>",
            color=0x747F8D if closed else 0xFF00FF,
        )
        embed.add_field(
            name=f"참가자 {len(self.members)}/{self.capacity}명",
            value=" · ".join(f"<@{member}>" for member in self.members),
        )
        if not closed:
            embed.set_footer(text="참가하면 이 채널에 이름이 표시돼요. 10분간 버튼 입력이 없으면 마감돼요.")
        return embed

    async def update(self, interaction: discord.Interaction, action: str):
        user_id = interaction.user.id
        async with self.lock:
            error = None
            if self.is_finished():
                error = "이미 마감됐어요."
            elif action == "close" and user_id != self.members[0]:
                error = "모집자만 마감할 수 있어요."
            elif action == "join":
                if user_id in self.members:
                    error = "이미 참가 중이에요."
                elif len(self.members) >= self.capacity:
                    error = "모집 인원이 다 찼어요."
                else:
                    self.members.append(user_id)
            elif action == "leave":
                if user_id == self.members[0]:
                    error = "모집자는 마감 버튼을 눌러 주세요."
                elif user_id not in self.members:
                    error = "아직 참가하지 않았어요."
                else:
                    self.members.remove(user_id)
            if error:
                await interaction.response.send_message(error, ephemeral=True)
                return
            self.join.disabled = len(self.members) >= self.capacity
            closing = action == "close"
            await interaction.response.edit_message(
                embed=self.embed(closed=closing), view=None if closing else self,
                allowed_mentions=discord.AllowedMentions.none(),
            )
            if closing:
                self.stop()

    @discord.ui.button(label="참가", style=discord.ButtonStyle.success)
    async def join(self, interaction: discord.Interaction, button: discord.ui.Button):
        await self.update(interaction, "join")

    @discord.ui.button(label="참가 취소")
    async def leave(self, interaction: discord.Interaction, button: discord.ui.Button):
        await self.update(interaction, "leave")

    @discord.ui.button(label="마감", style=discord.ButtonStyle.danger)
    async def close(self, interaction: discord.Interaction, button: discord.ui.Button):
        await self.update(interaction, "close")

    async def on_timeout(self):
        async with self.lock:
            if self.message:
                try:
                    await self.message.edit(embed=self.embed(closed=True), view=None)
                except discord.HTTPException:
                    # 모집 글이 이미 삭제됐거나 봇 권한이 회수된 경우입니다.
                    pass


class GuideTools(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot
        self.started_at = time.monotonic()

    async def monster_autocomplete(self, interaction: discord.Interaction, current: str):
        return monster_options(getattr(interaction.namespace, "게임", None), current)

    @app_commands.command(name="비교", description="같은 게임의 몬스터 두 종류를 비교합니다.")
    @app_commands.choices(game=GAME_CHOICES)
    @app_commands.rename(game="게임", first="첫번째", second="두번째")
    @app_commands.autocomplete(first=monster_autocomplete, second=monster_autocomplete)
    async def compare(self, interaction: discord.Interaction, game: str, first: str, second: str):
        try:
            embed = comparison_embed(game, first, second)
        except ValueError as error:
            await interaction.response.send_message(str(error), ephemeral=True)
            return
        await interaction.response.send_message(embed=embed, ephemeral=True)

    @app_commands.command(name="오늘의팁", description="공략에서 첫 플레이에 도움이 되는 팁을 뽑습니다.")
    @app_commands.choices(game=GAME_CHOICES)
    @app_commands.rename(game="게임")
    async def tip(self, interaction: discord.Interaction, game: str | None = None):
        await interaction.response.send_message(embed=beginner_tip(game or random.choice(COOP_GAMES)), ephemeral=True)

    @app_commands.command(name="패치노트", description="연삼이 공략에 반영된 업데이트 내역과 출처를 봅니다.")
    @app_commands.choices(game=GAME_CHOICES)
    @app_commands.rename(game="게임")
    async def patch_notes(self, interaction: discord.Interaction, game: str):
        await interaction.response.send_message(embed=release_embed(game), ephemeral=True)

    @app_commands.command(name="즐겨찾기", description="내가 저장한 공략을 열거나 삭제합니다.")
    async def bookmarks(self, interaction: discord.Interaction):
        await show_bookmarks(interaction)

    @app_commands.command(name="봇상태", description="연삼이의 연결 상태와 가동 시간, 응답 지연을 봅니다.")
    async def status(self, interaction: discord.Interaction):
        hours, rest = divmod(int(time.monotonic() - self.started_at), 3600)
        minutes, seconds = divmod(rest, 60)
        latency = self.bot.latency
        ping = f"{latency * 1000:.0f} ms" if math.isfinite(latency) else "측정 중"
        state = "연결됨" if self.bot.is_ready() else "연결 대기"
        await interaction.response.send_message(
            f"**연삼이 · {state}**\n가동 {hours}시간 {minutes}분 {seconds}초 · Discord 응답 지연 {ping}",
            ephemeral=True,
        )

    @app_commands.command(name="모집", description="현재 채널에 참가 버튼과 공개 참가자 명단을 게시합니다.")
    @app_commands.guild_only()
    @app_commands.choices(game=GAME_CHOICES)
    @app_commands.rename(game="게임", capacity="인원")
    @app_commands.describe(capacity="모집자를 포함한 총인원입니다.")
    async def recruit(self, interaction: discord.Interaction, game: str, capacity: app_commands.Range[int, 2, 12]):
        view = PartyView(interaction.user.id, game, capacity)
        response = await interaction.response.send_message(
            embed=view.embed(), view=view, allowed_mentions=discord.AllowedMentions.none(),
        )
        if response.message_id and hasattr(interaction.channel, "get_partial_message"):
            view.message = interaction.channel.get_partial_message(response.message_id)


async def setup(bot):
    await bot.add_cog(GuideTools(bot))
