import asyncio
import io
import json
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "bot"))
import local_launcher as launcher  # noqa: E402
import main as bot_main  # noqa: E402


class RuntimeHealthTests(unittest.IsolatedAsyncioTestCase):
    async def test_ready_disconnect_resume_restores_http_status_without_reinitializing(self):
        application_info = AsyncMock(return_value=SimpleNamespace(id=123))
        bot = SimpleNamespace(application_info=application_info, user=SimpleNamespace(id=123), guilds=[])
        self.enterContext(patch.object(bot_main, "bot", bot))
        self.enterContext(patch.object(bot_main, "initial_guild_sync_done", False))
        self.enterContext(patch.dict(bot_main.HEALTH_STATE, status="starting"))
        server = self.enterContext(ThreadingHTTPServer(("127.0.0.1", 0), bot_main.HealthHandler))
        thread = threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join, 2)
        self.addCleanup(server.shutdown)

        def request():
            try:
                response = urlopen(f"http://127.0.0.1:{server.server_port}/health", timeout=2)
            except HTTPError as error:
                response = error
            with response:
                return response.status, json.load(response)

        for event, expected_code, status in (
            (None, 503, "starting"),
            (bot_main.on_ready, 200, "ok"),
            (bot_main.on_disconnect, 503, "reconnecting"),
            (bot_main.on_resumed, 200, "ok"),
        ):
            if event:
                await event()
            with self.subTest(status=status):
                self.assertEqual(await asyncio.to_thread(request), (
                    expected_code, {"ready": expected_code == 200, "status": status}
                ))
                self.assertEqual(launcher.read_bot_health(server.server_port)["status"], status)
        application_info.assert_awaited_once()


class RuntimeLogTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.path = self.root / "bot.log"

    def test_tail_reads_bounded_bytes_and_preserves_korean_and_emoji(self):
        suffix = "감사합니다 🐶\r\n연삼이"
        data = (("몸체" * 1_000_000) + suffix).encode()
        stream = io.BytesIO(data)
        with patch.object(Path, "open", return_value=stream), patch.object(stream, "read", wraps=stream.read) as read:
            self.assertEqual(launcher.read_tail(self.path, 8), suffix.replace("\r\n", "\n")[-8:])
            read.assert_called_once_with(32)
        self.assertEqual(launcher.read_tail(self.path), "아직 로그가 없습니다.")
        self.assertEqual(launcher.read_tail(self.path, 0), "")

    def test_rotates_and_keeps_only_recent_backups(self):
        handler = launcher.RotatingFileHandler(
            self.path, maxBytes=128, backupCount=launcher.LOG_BACKUPS, encoding="utf-8"
        )
        stream = io.StringIO("".join(f"{i:02d} 연삼이 상태 확인 🐶\n" for i in range(100)))
        launcher.capture_output(stream, handler)
        self.assertTrue(stream.closed)
        self.assertEqual(len(list(self.root.glob("bot.log*"))), 1 + launcher.LOG_BACKUPS)
        self.assertTrue(launcher.read_tail(self.path).endswith("99 연삼이 상태 확인 🐶\n"))
        for path in self.root.glob("bot.log*"):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("00 연삼이", text)
            self.assertNotIn("�", text)
