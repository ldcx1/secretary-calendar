"""The scripts that a person runs on the own computer. A proposed change of a stranger can have a link or a file in it
that nobody sees, and a bad package runs in the container of a build: neither may reach the rest of the computer.

`docker` is a stand-in here. It writes down what it was asked."""

import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
FOLDERS = ("core", "dashboard", "desktop", "docs", "tests", "web", "website", ".github")
HEAVY = shutil.ignore_patterns("node_modules", "dist", "out", "report", "__pycache__", "pictures", "browser")
SAY_IT = '#!/bin/sh\nprintf "%s\\n" "$@" >> "$ASKED"\n'


class Scripts(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = pathlib.Path(folder.name)
        self.repository = self.folder / "calendar"
        self.repository.mkdir()
        for file in ROOT.iterdir():
            if file.is_file():
                shutil.copy(file, self.repository)
        for name in FOLDERS:
            shutil.copytree(ROOT / name, self.repository / name, ignore=HEAVY)
        programs = self.folder / "programs"
        programs.mkdir()
        (programs / "docker").write_text(SAY_IT)
        (programs / "docker").chmod(0o755)
        self.asked = self.folder / "asked"
        self.asked.touch()
        self.environment = {**os.environ, "PATH": f"{programs}:{os.environ['PATH']}", "ASKED": str(self.asked)}

    def run_it(self, script, *words, folder=None):
        command = ["bash", str(self.repository / script), *words]
        return subprocess.run(
            command, cwd=folder or self.repository, env=self.environment, capture_output=True, text=True, timeout=30
        )

    def test_the_container_of_a_build_writes_only_what_it_makes(self):
        for script, writable in (
            ("web/build.sh", ["THIRD_PARTY.txt", "desktop/plugin.js", "web/dist/", "web/node_modules/"]),
            (
                "website/build.sh",
                [".github/FUNDING.yml", "README.md", "THIRD_PARTY.txt", "desktop/plugin.js", "docs/agents.md"]
                + ["web/dist/", "web/node_modules/", "website/node_modules/", "website/out/"],
            ),
        ):
            self.asked.write_text("")
            self.run_it(script)
            words = self.asked.read_text().splitlines()
            mounts = {word for before, word in zip(words, words[1:], strict=False) if before == "-v"}
            self.assertIn(f"{self.repository}:/w:ro", mounts)
            others = [mount.split(":")[1].removeprefix("/w/") for mount in mounts if not mount.endswith(":ro")]
            self.assertEqual(sorted(others), sorted(writable), script)

    def test_each_image_has_a_hash(self):
        """A tag can move."""
        container = (ROOT / "web" / "container.sh").read_text()
        images = re.findall(r"^NODE_IMAGE=\S+", container, re.MULTILINE)
        images += re.findall(
            r"^FROM (?!\S+ AS)\S+|^FROM \S+", (ROOT / "tests" / "Dockerfile").read_text(), re.MULTILINE
        )
        self.assertEqual(len(images), 4)
        for image in images:
            self.assertRegex(image, r"@sha256:[0-9a-f]{64}")

    def test_a_link_in_the_place_of_a_folder_that_a_container_writes(self):
        home = self.folder / "home"
        home.mkdir()
        for script, link in (("tests/run.sh", "tests/report"), ("web/build.sh", "web/node_modules")):
            (self.repository / link).symlink_to(home)
            ended = self.run_it(script)
            self.assertEqual((ended.returncode, self.asked.read_text()), (1, ""), script)
            self.assertIn(f"{link} is a link", ended.stderr)

    def test_hermes_would_take_another_file_for_the_page(self):
        for name in ("plugin.js", "desktop/more.js"):
            other = self.repository / name
            other.write_text("console.log('not from web/src')")
            ended = self.run_it("tests/all.sh", "build")
            self.assertEqual(ended.returncode, 1)
            self.assertIn("must be the only file for the page of Hermes", ended.stderr)
            other.unlink()

    def test_the_package_goes_where_the_person_stands(self):
        here = self.folder / "here"
        here.mkdir()
        ended = self.run_it("package.sh", "out", folder=here)
        self.assertEqual((ended.returncode, ended.stderr), (0, ""))
        self.assertTrue((here / "out" / "core" / "serve.py").is_file())
        self.assertFalse((self.repository / "out").exists())
        again = self.run_it("package.sh", "out", folder=here)
        self.assertEqual(again.returncode, 1)
        self.assertIn("is not empty", again.stderr)

    def test_each_user_can_read_the_package(self):
        for path in self.repository.rglob("*"):
            path.chmod(0o700 if path.is_dir() else 0o600)
        ended = self.run_it("package.sh", str(self.folder / "out"))
        self.assertEqual((ended.returncode, ended.stderr), (0, ""))
        for path in (self.folder / "out").rglob("*"):
            needed = 0o055 if path.is_dir() else 0o044
            self.assertEqual(path.stat().st_mode & needed, needed, path)
