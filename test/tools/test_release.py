import contextlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.output import publish
from scripts.source import git, identity


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(contextlib.chdir(directory))

    def test_identity_follows_bytes_without_changing_the_index(self):
        git("init", "--quiet")
        Path("os").mkdir()
        path = Path("os/file with spaces")
        path.write_text("original")
        git("add", "os")
        git("-c", "user.name=Test", "-c", "user.email=t@example.org",
            "commit", "-q", "-m", "Original")
        original = identity()

        path.write_text("staged")
        git("add", "os")
        staged = identity()
        self.assertNotEqual(original["tracked"], staged["tracked"])

        path.write_text("working")
        work = identity()
        self.assertEqual(work["tracked"][str(path)], "100644 " + git("hash-object", path))
        self.assertEqual(git("show", f":{path}"), "staged")
        new = Path("os/new")
        new.write_text("new")
        self.assertEqual(identity()["local"][str(new)], "100644 " + git("hash-object", new))

        path.unlink()
        self.assertNotIn(str(path), identity()["tracked"])
        self.assertEqual(git("stash", "list"), "")

    def test_failed_build_preserves_previous_release(self):
        output = Path("dist")
        output.mkdir()
        (output / "index.html").write_text("last good build")
        with patch("scripts.output.host", side_effect=subprocess.CalledProcessError(1, "build")):
            with self.assertRaises(subprocess.CalledProcessError):
                publish(output, "build")
        self.assertEqual((output / "index.html").read_text(), "last good build")
