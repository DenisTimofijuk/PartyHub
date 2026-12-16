"""Focused offline importer tests. Run with Python 3.10+ and Pillow."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from PIL import Image, ImageDraw

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/pictures-inventory.py"


class PictureInventoryTest(unittest.TestCase):
    def test_repeat_import_aliases_near_review_and_contact_sheet(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            inputs = root / "input"
            inputs.mkdir()
            deck = root / "deck"
            picture = Image.new("RGB", (630, 400), "white")
            ImageDraw.Draw(picture).rectangle((106, 55, 390, 240), fill="black")
            picture.save(inputs / "original.png")
            (inputs / "same.png").write_bytes((inputs / "original.png").read_bytes())

            def run(*args):
                return subprocess.check_output(
                    [sys.executable, str(SCRIPT), "--inventory", str(deck), *args], text=True,
                )

            def import_set(*args):
                return run("import", str(inputs), "--source", "test",
                           "--reference", "synthetic fixture", "--rights", "test only", *args)

            def items():
                return json.loads((deck / "inventory.json").read_text())["pictures"]

            self.assertIn("1 added, 1 duplicates", import_set())
            first = items()[0]
            self.assertEqual(len(first["sources"]), 2)
            self.assertEqual(len(first["fingerprint"]), 16)
            with Image.open(deck / (first["id"] + ".webp")) as saved:
                self.assertEqual(saved.size, (512, 512))
                self.assertEqual(saved.format, "WEBP")
                self.assertEqual(saved.getpixel((256, 8)), (255, 255, 255))
            self.assertIn("0 added, 2 duplicates", import_set())
            self.assertEqual(items(), [first])

            picture.resize((315, 200)).save(inputs / "recompressed.jpg", quality=47)
            self.assertIn("Review possible duplicate: recompressed.jpg", import_set())
            self.assertEqual(items(), [first])

            # A different color composition has a similar grayscale fingerprint:
            # only a human-reviewed override should add it.
            different = Image.new("RGB", (630, 400), "white")
            ImageDraw.Draw(different).rectangle((106, 55, 390, 240), fill="navy")
            different.save(inputs / "different.png")
            Image.new("RGB", (10, 10), "green").save(inputs / "same.png")
            report = import_set("--allow-near", "different.png")
            self.assertIn("Review changed source ID: same.png", report)
            self.assertIn("1 added", report)
            self.assertEqual(len(items()), 2)
            self.assertEqual(items()[0]["id"], first["id"])

            sheet = root / "review.html"
            run("sheet", "--output", str(sheet))
            self.assertIn("2 accepted pictures", sheet.read_text())
            self.assertIn(f'deck/{first["id"]}.webp', sheet.read_text())


if __name__ == "__main__":
    unittest.main()
