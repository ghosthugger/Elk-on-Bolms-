import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from tools import build


class BuildTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        src = self.root / 'src'
        src.mkdir()
        self.shell = src / 'shell.html'
        self.template = '/*WORLD*//*SCORES*//*GAME*/'
        self.shell.write_text(self.template, encoding='utf-8')
        for path in ('world.js', 'scores.js', 'game.js'):
            (src / path).write_text('älg', encoding='utf-8')
        self.modules = ['src/game.js']

    def test_missing_and_repeated_markers(self):
        for template in (self.template[9:], self.template + '/*WORLD*/'):
            self.shell.write_text(template, encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'exactly one .*WORLD'):
                build.build(self.root, self.modules)

    def test_unlisted_and_duplicate_modules(self):
        with self.assertRaisesRegex(ValueError, 'unlisted .*game.js'):
            build.build(self.root, [])
        with self.assertRaisesRegex(ValueError, 'Duplicate .*game.js'):
            build.build(self.root, self.modules * 2)

    def test_empty_generated_input(self):
        (self.root / 'src/world.js').write_text('  ', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'Empty .*world.js'):
            build.build(self.root, self.modules)

    def test_counts_bytes_and_rejects_the_limit_before_replacing_output(self):
        size = build.build(self.root, self.modules)
        output = self.root / 'game.html'
        original = output.read_bytes()
        self.assertEqual(size, len(original))
        self.assertGreater(size, len(original.decode()))
        self.shell.write_text(self.template + 'å', encoding='utf-8')
        with patch.object(build, 'MAX_BYTES', size + 2):
            with self.assertRaisesRegex(ValueError, 'must be under'):
                build.build(self.root, self.modules)
        self.assertEqual(output.read_bytes(), original)
