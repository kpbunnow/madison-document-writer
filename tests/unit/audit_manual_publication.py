"""Manual editions are generated in staging and replaced together, or not at all."""

import json, os, re, shutil, tempfile, unittest, zipfile
import xml.etree.ElementTree as ET
from xml.dom import minidom
from html import escape
from pathlib import Path
from unittest.mock import patch
import build_manual as manual

ROOT = Path(__file__).resolve().parents[2]
IDENTITY = {k: json.loads((ROOT / "version.json").read_bytes())[k] for k in ("release", "helperVersion")}
PDF_HEADER = b"%PDF-1.7\n/StructTreeRoot synthetic tagged print\n"


def pandoc(arguments, source):
    """Synthetic stand-in for pandoc: just enough HTML and Word structure to validate."""
    if "--to=html5" in arguments:
        lines = []
        for line in source.splitlines():
            heading = re.match(r"^## (.+) \{#(chapter-\d+)\}$", line)
            if line.startswith("<!-- media:"):
                lines.append(line)  # pandoc passes raw HTML comments through
            else:
                lines.append('<h2 id="' + heading[2] + '">' + escape(heading[1]) + "</h2>" if heading else "<p>" + escape(line) + "</p>")
        return "\n".join(lines).encode("utf-8")
    output = next(a.removeprefix("--output=") for a in arguments if a.startswith("--output="))
    body = "".join("<w:p><w:r><w:t>" + escape(line) + "</w:t></w:r></w:p>" for line in source.splitlines())
    with zipfile.ZipFile(output, "w") as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="' + manual.WORD["w"] + '"><w:body>' + body + "</w:body></w:document>")
    return b""


def printer(html, pdf):
    pdf.write_bytes(PDF_HEADER + " ".join(manual.VisibleText(html.read_text(encoding="utf-8")).parts).encode("utf-8"))


def read_pdf(path):
    return path.read_bytes().removeprefix(PDF_HEADER).decode("utf-8")


class ManualPublication(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.staff = Path(self.temp.name) / "staff"
        self.staff.mkdir()
        for name in ["PROGRAM-MANUAL.md", "manual-style.css", "manual-search.js", "manual-media.json", "Program_Instruction_Manual.docx"]:
            shutil.copyfile(ROOT / "docs/staff" / name, self.staff / name)
        shutil.copytree(ROOT / "docs/staff/manual-media", self.staff / "manual-media")
        self.build()
        self.maintained = self.snapshot()

    def tearDown(self):
        self.temp.cleanup()

    def build(self, **overrides):
        options = {"expected": IDENTITY, "pandoc": pandoc, "printer": printer, "read_pdf": read_pdf, **overrides}
        return manual.build(self.staff, **options)

    def snapshot(self):
        return {name: ((self.staff / name).read_bytes(), (self.staff / name).stat().st_mtime_ns) for name in manual.EDITIONS}

    def edit_text(self, old, new):
        path = self.staff / "PROGRAM-MANUAL.md"
        text = path.read_text(encoding="utf-8")
        self.assertIn(old, text)
        path.write_text(text.replace(old, new, 1), encoding="utf-8")

    def edit_source(self):
        path = self.staff / "PROGRAM-MANUAL.md"
        path.write_text(path.read_text(encoding="utf-8").replace("This manual explains", "This revised manual explains", 1), encoding="utf-8")

    def assert_unchanged_and_clean(self):
        self.assertEqual(self.snapshot(), self.maintained)
        self.assertEqual([p.name for p in self.staff.iterdir() if p.name.startswith(".")], [])

    def test_successful_build_produces_matching_editions(self):
        self.edit_source()
        digest = self.build()
        self.assertEqual(digest, manual.source_digest(self.staff))
        manual.check_editions(self.staff, digest, IDENTITY, read_pdf)
        html = (self.staff / "PROGRAM-MANUAL.html").read_text(encoding="utf-8")
        self.assertIn('<html lang="en">', html)
        self.assertEqual([html.count('id="chapter-' + str(n) + '"') for n in range(1, 23)], [1] * 22)
        self.assertEqual([p.name for p in self.staff.iterdir() if p.name.startswith(".")], [])

    def test_media_search_and_anchors_are_embedded(self):
        self.edit_source()
        self.build()
        html = (self.staff / "PROGRAM-MANUAL.html").read_text(encoding="utf-8")
        record = json.loads((self.staff / "manual-media.json").read_text(encoding="utf-8"))
        for item in record["items"]:
            self.assertEqual(html.count('id="figure-' + item["id"] + '"'), 1, item["id"])
        clips = [item for item in record["items"] if item["kind"] == "clip"]
        self.assertTrue(clips, "the manual carries captioned clips")
        self.assertEqual(html.count('<track kind="captions"'), len(clips))
        self.assertEqual(html.count("data:video/webm;base64,"), len(clips))
        self.assertIn("data-manual-search", html)
        self.assertIn("<script>", html)
        self.assertNotIn('src="manual-media/', html, "media are embedded, never fetched beside the manual")
        word = zipfile.ZipFile(self.staff / "Program_Instruction_Manual.docx").read("word/document.xml").decode()
        self.assertIn("The HTML manual plays this video with captions", word)

    def test_contents_does_not_repeat_the_ordered_lists_chapter_numbers(self):
        html = (self.staff / "PROGRAM-MANUAL.html").read_text(encoding="utf-8")
        contents = re.search(r'<nav id="manual-contents"[^>]*><h2>Contents</h2><ol>(.*?)</ol></nav>', html, re.S)
        self.assertIsNotNone(contents)
        links = re.findall(r'<li><a href="#chapter-(\d+)">(.*?)</a></li>', contents[1])
        chapters = re.findall(r"^## (\d+) (.+)$", (self.staff / "PROGRAM-MANUAL.md").read_text(encoding="utf-8"), re.M)
        self.assertEqual(links, [(number, escape(title)) for number, title in chapters])
        self.assertEqual([int(number) for number, _ in links], list(range(1, 23)))
        self.assertIn('<h2 id="chapter-1">1 Start here and daily routine</h2>', html, "chapter headings keep their own numbers")

    def test_portrait_figures_fit_a_printed_page_without_stretching(self):
        media = manual.load_media(self.staff)
        for name, item in media.items():
            with self.subTest(name=name):
                text = manual.word_figure(item, self.staff, 1)
                width = float(re.search(r"\{width=([0-9.]+)in\}", text)[1])
                self.assertLessEqual(width, 6.5)
                self.assertLessEqual(width * item["size"][1] / item["size"][0], 7)

    def test_changed_missing_or_unplaced_media_are_never_published(self):
        record = json.loads((self.staff / "manual-media.json").read_text(encoding="utf-8"))
        first, clip = record["items"][0], next(i for i in record["items"] if i["kind"] == "clip")
        cases = {
            "changed still": lambda: (self.staff / first["image"]["file"]).write_bytes(b"\x89PNG changed"),
            "changed captions": lambda: (self.staff / clip["captions"]["file"]).write_text("WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.000\nOther\n"),
            "missing video": lambda: (self.staff / clip["video"]["file"]).unlink(),
            "unrecorded media": lambda: self.edit_text("<!-- media:" + first["id"] + " -->", "<!-- media:not-recorded -->"),
            "unplaced media": lambda: self.edit_text("<!-- media:" + first["id"] + " -->", ""),
            "placed twice": lambda: self.edit_text(
                "<!-- media:" + first["id"] + " -->", "<!-- media:" + first["id"] + " -->\n\n<!-- media:" + first["id"] + " -->"
            ),
        }
        for label, damage in cases.items():
            with self.subTest(case=label):
                saved = {p: p.read_bytes() for p in [self.staff / "PROGRAM-MANUAL.md", *(self.staff / "manual-media").iterdir()]}
                damage()
                with self.assertRaises(ValueError):
                    self.build()
                self.assert_unchanged_and_clean()
                for path in (self.staff / "manual-media").iterdir():
                    if path not in saved:
                        path.unlink()
                for path, raw in saved.items():
                    path.write_bytes(raw)

    def test_pdf_failure_leaves_every_maintained_edition_unchanged(self):
        self.edit_source()

        def fail(html, pdf):
            raise RuntimeError("synthetic PDF generation failure")

        with self.assertRaisesRegex(RuntimeError, "synthetic PDF"):
            self.build(printer=fail)
        self.assert_unchanged_and_clean()

    def test_invalid_output_is_never_published(self):
        self.edit_source()
        cases = {
            "untagged PDF": {"printer": lambda html, pdf: pdf.write_bytes(b"%PDF-1.7 untagged")},
            "wrong identity": {"expected": {**IDENTITY, "helperVersion": "2026.10.21.99"}},
            "Word without digest": {"pandoc": lambda a, s: pandoc(a, s if "--to=html5" in a else s.rsplit("Manual source digest", 1)[0])},
        }
        for label, override in cases.items():
            with self.subTest(case=label), self.assertRaises(ValueError):
                self.build(**override)
            self.assert_unchanged_and_clean()

    def test_failure_while_replacing_restores_the_previous_set(self):
        self.edit_source()
        real, moves = os.replace, []

        def interrupted(source, target):
            if Path(source).parent.name.startswith(".manual-staging-"):
                moves.append(Path(target).name)
                if len(moves) == 2:
                    raise OSError("synthetic interruption while replacing")
            return real(source, target)

        with patch.object(os, "replace", interrupted), self.assertRaisesRegex(OSError, "synthetic"):
            self.build()
        self.assertEqual(moves, list(manual.EDITIONS[:2]))
        self.assertEqual({n: v[0] for n, v in self.snapshot().items()}, {n: v[0] for n, v in self.maintained.items()})
        self.assertEqual([p.name for p in self.staff.iterdir() if p.name.startswith(".")], [])

    def test_crash_recovery_completes_or_rolls_back(self):
        backup = self.staff / manual.BACKUP
        for state in ("replacing", "replaced"):
            with self.subTest(state=state):
                backup.mkdir()
                for name in manual.EDITIONS:
                    shutil.copyfile(self.staff / name, backup / name)
                    (self.staff / name).write_bytes(b"NEW " + name.encode())
                (self.staff / manual.JOURNAL).write_text(json.dumps({"state": state, "previous": list(manual.EDITIONS)}), encoding="utf-8")
                manual.recover(self.staff)
                current = {n: (self.staff / n).read_bytes() for n in manual.EDITIONS}
                if state == "replacing":
                    self.assertEqual(current, {n: v[0] for n, v in self.maintained.items()})
                else:
                    self.assertEqual(current, {n: b"NEW " + n.encode() for n in manual.EDITIONS})
                    for name, (raw, _) in self.maintained.items():
                        (self.staff / name).write_bytes(raw)
                self.assertFalse(backup.exists() or (self.staff / manual.JOURNAL).exists())

    def test_same_release_stale_pdf_is_detected(self):
        self.edit_source()
        digest = manual.source_digest(self.staff)
        staging = Path(self.temp.name) / "partial"
        staging.mkdir()
        manual.render(self.staff, staging, digest, pandoc, printer)
        for name in manual.EDITIONS[:2]:
            shutil.copyfile(staging / name, self.staff / name)
        with self.assertRaisesRegex(ValueError, "PDF edition lacks 'Manual source digest " + digest):
            manual.check_editions(self.staff, digest, IDENTITY, read_pdf)

    def test_real_word_rebuilds_keep_unique_styles_and_original_layout(self):
        word = self.staff / "Program_Instruction_Manual.docx"
        shutil.copyfile(ROOT / "docs/staff" / word.name, word)
        with zipfile.ZipFile(word) as archive:
            baseline = archive.read("word/styles.xml")
            retained = {name: archive.read(name) for name in archive.namelist() if "/media/" in name or "/fonts/" in name or name.endswith(".rels")}
        ns = "{" + manual.WORD["w"] + "}"
        styles = ET.fromstring(baseline)
        original = {
            node.get(ns + "styleId"): ET.canonicalize(ET.tostring(node, encoding="unicode"))
            for node in styles
            if node.tag == ns + "style" and not node.get(ns + "styleId", "").endswith("Tok")
        }
        for _ in range(2):
            self.build(pandoc=manual.run_pandoc)
            with zipfile.ZipFile(word) as archive:
                current = ET.fromstring(archive.read("word/styles.xml"))
                ids = [node.get(ns + "styleId") for node in current if node.tag == ns + "style"]
                self.assertEqual(len(ids), len(set(ids)), "actual Pandoc rebuild must not accumulate duplicate style IDs")
                layout = {
                    node.get(ns + "styleId"): ET.canonicalize(ET.tostring(node, encoding="unicode"))
                    for node in current
                    if node.get(ns + "styleId") in original
                }
                self.assertEqual(layout, original, "existing text, heading and table styles remain unchanged")
                self.assertEqual({name: archive.read(name) for name in retained}, retained, "media, fonts and relationships remain unchanged")

    def test_conflicting_word_styles_refuse_before_publication(self):
        word = self.staff / "Program_Instruction_Manual.docx"
        with zipfile.ZipFile(ROOT / "docs/staff" / word.name) as archive:
            parts = {name: archive.read(name) for name in archive.namelist()}
        document = minidom.parseString(parts["word/styles.xml"])
        try:
            original = next(
                node
                for node in document.getElementsByTagNameNS(manual.WORD["w"], "style")
                if node.getAttributeNS(manual.WORD["w"], "styleId") == "Normal"
            )
            style = original.cloneNode(deep=True)
            value = "1" if style.getAttributeNS(manual.WORD["w"], "customStyle") != "1" else "0"
            style.setAttributeNS(manual.WORD["w"], style.prefix + ":customStyle", value)
            document.documentElement.appendChild(style)
            parts["word/styles.xml"] = document.toxml(encoding="utf-8")
        finally:
            document.unlink()
        with zipfile.ZipFile(word, "w") as archive:
            for name, data in parts.items():
                archive.writestr(name, data)
        self.maintained = self.snapshot()
        self.edit_source()
        with self.assertRaisesRegex(ValueError, "Conflicting Word style definitions: Normal"):
            self.build(pandoc=manual.run_pandoc)
        self.assert_unchanged_and_clean()

    def test_pdf_inspection_is_required(self):
        with patch.object(shutil, "which", return_value=None), self.assertRaisesRegex(RuntimeError, "pdftotext"):
            manual.pdf_text(self.staff / "Program_Instruction_Manual.pdf")


if __name__ == "__main__":
    unittest.main()
