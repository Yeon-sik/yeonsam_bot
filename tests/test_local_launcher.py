import asyncio
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from urllib.request import urlopen
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "bot"))
import local_launcher as launcher  # noqa: E402


class LocalLauncherTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.enterContext(patch.dict(os.environ, {}, clear=True))
        self.enterContext(patch.object(launcher, "ROOT", self.root))
        self.enterContext(patch.object(launcher, "ENV_FILE", self.root / ".env"))
        self.enterContext(patch.object(launcher, "PACKAGED", True))
        self.enterContext(patch.object(sys, "executable", str(self.root / "YeonsamBot.exe")))
        self.popen = self.enterContext(patch.object(launcher.subprocess, "Popen"))

    def test_first_run_preserves_user_file_and_waits_for_token(self):
        self.enterContext(patch.object(launcher, "AdminServer"))
        self.enterContext(patch("builtins.print"))
        self.enterContext(patch.object(sys, "argv", ["launcher", "--no-browser"]))
        self.assertEqual(launcher.main(), 0)
        self.assertEqual(launcher.ENV_FILE.read_text(), "DISCORD_BOT_TOKEN=\n")
        existing = "# My settings\nBOT_DATA_DIR=custom\n"
        launcher.ENV_FILE.write_text(existing)
        self.assertEqual(launcher.main(), 0)
        self.assertEqual(launcher.ENV_FILE.read_text(), existing)
        self.popen.assert_not_called()

    def test_packaged_child_reloads_token_and_starts_only_once(self):
        supervisor = launcher.BotSupervisor(8788)
        self.assertFalse(supervisor.start()[0])
        launcher.ENV_FILE.write_text("DISCORD_BOT_TOKEN=placeholder\nBOT_DATA_DIR=custom\n")
        self.popen.return_value.poll.return_value = None
        self.popen.return_value.pid = 1234
        self.popen.return_value.stdout = io.StringIO("봇 로그\n")
        with patch.object(launcher, "ensure_dependencies") as install:
            self.assertTrue(supervisor.start()[0])
            self.assertTrue(supervisor.start()[0])
            install.assert_not_called()
        self.popen.assert_called_once()
        args, kwargs = self.popen.call_args
        self.assertEqual(args[0], [sys.executable, "--bot-child"])
        self.assertEqual(kwargs["cwd"], self.root)
        self.assertEqual(kwargs["env"]["TOKEN"], "placeholder")
        self.assertEqual(kwargs["env"]["BOT_DATA_DIR"], str(self.root / "custom"))
        self.assertEqual(kwargs["env"]["BOT_HEALTH_HOST"], "127.0.0.1")
        self.assertEqual(kwargs["env"]["PORT"], "8788")
        self.assertEqual(kwargs["stdin"], launcher.subprocess.PIPE)
        self.assertEqual(kwargs["stdout"], launcher.subprocess.PIPE)
        self.assertTrue((self.root / "custom" / "admin" / "bot.log").exists())
        with patch.object(launcher, "read_bot_health", return_value={"ready": False}):
            self.assertNotIn("placeholder", json.dumps(supervisor.status()))
        self.popen.return_value.poll.side_effect = [None, 0]
        supervisor.stop()
        self.popen.return_value.stdin.close.assert_called()
        self.popen.return_value.terminate.assert_not_called()
        self.assertIsNone(supervisor.process)
        self.assertIsNone(supervisor.log_thread)
        self.assertTrue(launcher.read_tail(supervisor.log_file).endswith("봇 로그\n"))

    def test_legacy_token_uses_existing_default_data_folder(self):
        environment, configured = launcher.build_runtime_environment({"TOKEN": "legacy"}, 8788)
        self.assertTrue(configured)
        self.assertEqual(environment["TOKEN"], "legacy")
        self.assertEqual(environment["BOT_DATA_DIR"], str(self.root / "data"))

    def test_panel_serves_the_same_avatar_as_the_homepage(self):
        with launcher.AdminServer(("127.0.0.1", 0), launcher.BotSupervisor(8788)) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://127.0.0.1:{server.server_port}"
                with urlopen(base + "/", timeout=3) as response:
                    self.assertIn(b'src="/yeonsam-avatar.png"', response.read())
                with urlopen(base + "/yeonsam-avatar.png", timeout=3) as response:
                    self.assertEqual(response.headers.get_content_type(), "image/png")
                    self.assertEqual(response.read(), (ROOT / "docs/assets/yeonsam-avatar.png").read_bytes())
            finally:
                server.shutdown()
                thread.join(timeout=3)

    def test_second_launcher_cannot_bind_the_same_port(self):
        supervisor = launcher.BotSupervisor(8788)
        with launcher.AdminServer(("127.0.0.1", 0), supervisor) as first:
            with self.assertRaises(OSError):
                with launcher.AdminServer(first.server_address, supervisor):
                    self.fail("Duplicate launcher bound the same port")


class LauncherLifetimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_launcher_pipe_eof_cancels_worker_and_runs_cleanup(self):
        from main import cancel_when_launcher_closes

        read_fd, write_fd = os.pipe()
        self.addCleanup(os.close, read_fd)
        started = asyncio.Event()
        cleaned_up = asyncio.Event()

        async def worker():
            cancel_when_launcher_closes(read_fd)
            started.set()
            try:
                await asyncio.Future()
            finally:
                cleaned_up.set()

        task = asyncio.create_task(worker())
        await asyncio.wait_for(started.wait(), timeout=3)
        self.assertFalse(task.done())
        os.close(write_fd)
        with self.assertRaises(asyncio.CancelledError):
            await asyncio.wait_for(task, timeout=3)
        self.assertTrue(cleaned_up.is_set())
