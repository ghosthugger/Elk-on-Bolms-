"""Runs deck/install.sh against a pretend Steam Deck: fake flatpak, steam and steamos-add-to-steam in a temporary home."""
import os
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

SCRIPT = Path(__file__).resolve().parent.parent / 'deck' / 'install.sh'
FAKES = {
    'id': 'echo 1000',
    'flatpak': 'echo "$@" >> "$HOME/flatpak.log"; [ "$1" != info ] || [ -e "$HOME/has-firefox" ]',
    'pgrep': '[ -e "$HOME/steam-runs" ]',
    'steam': 'if [ "$1" = -shutdown ]; then rm -f "$HOME/steam-runs"; else touch "$HOME/steam-runs"; fi',
    'steamos-add-to-steam': '[ -e "$HOME/steam-runs" ] && [ ! -e "$HOME/refuse" ] && grep ^Name= "$1" >> "$HOME/.local/share/Steam/userdata/42/config/shortcuts.vdf"',
}


class DeckInstallTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name) / 'home'
        steam = self.home / '.local/share/Steam'
        self.shortcuts = steam / 'userdata/42/config/shortcuts.vdf'
        self.layouts = steam / 'steamapps/common/Steam Controller Configs/42/config/configset_controller_neptune.vdf'
        self.templates = steam / 'controller_base/templates'
        for folder in (self.shortcuts.parent, self.layouts.parent, self.templates):
            folder.mkdir(parents=True)
        for name in ('gamepad+mouse', 'gamepad_fps', 'wasd'):
            (self.templates / f'controller_neptune_{name}.vdf').touch()
        self.bin = Path(tmp.name) / 'bin'
        self.bin.mkdir()
        for name, body in FAKES.items():
            (self.bin / name).write_text('#!/bin/bash\n' + body + '\n')
            (self.bin / name).chmod(0o755)
        (self.home / 'steam-runs').touch()

    def install(self):
        # through a pipe, the way the page tells the player to
        return subprocess.run(['bash'], input=SCRIPT.read_text(encoding='utf-8'), capture_output=True, text=True, timeout=60,
                              env={**os.environ, 'HOME': str(self.home), 'PATH': f'{self.bin}:{os.environ["PATH"]}', 'ELK_TICK': '0'})

    def test_installs_everything(self):
        old = '"controller_config"\n{\n\t"another game"\n\t{\n\t\t"workshop"\t\t"123"\n\t}\n}\n'
        self.layouts.write_text(old)
        r = self.install()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn('Klart!', r.stdout)
        log = (self.home / 'flatpak.log').read_text()
        self.assertIn('install --user -y --noninteractive flathub org.mozilla.firefox', log)
        self.assertIn('override --user --filesystem=/run/udev:ro', log)
        self.assertIn('Elk on Bolmso', self.shortcuts.read_text())
        self.assertEqual(self.layouts.read_text(), old[:-2] + '\t"elk on bolmso"\n\t{\n\t\t"template"\t\t"controller_neptune_gamepad+mouse.vdf"\n\t}\n}\n')
        self.assertEqual(self.layouts.with_name(self.layouts.name + '.before-elk').read_text(), old)
        start = self.home / '.local/share/elk-on-bolmso/start.sh'
        subprocess.run([start], env={**os.environ, 'HOME': str(self.home), 'PATH': f'{self.bin}:{os.environ["PATH"]}'}, check=True)
        self.assertRegex((self.home / 'flatpak.log').read_text().splitlines()[-1], r'^run org.mozilla.firefox .*--kiosk https://\S+/\?deck$')

    def test_running_again_changes_nothing(self):
        (self.home / 'has-firefox').touch()
        (self.home / 'steam-runs').unlink()   # and Steam is started when it is needed
        self.install()
        before = self.shortcuts.read_text(), self.layouts.read_text()
        r = self.install()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual((self.shortcuts.read_text(), self.layouts.read_text()), before)
        self.assertNotIn('install', (self.home / 'flatpak.log').read_text())

    def test_unknown_layout_file_is_left_alone(self):
        self.layouts.write_text('something else {')
        r = self.install()
        self.assertEqual(self.layouts.read_text(), 'something else {')
        self.assertIn('Gamepad with Mouse Trackpad', r.stdout)

    def test_steam_says_no(self):
        (self.home / 'refuse').touch()
        r = self.install()
        self.assertEqual(r.returncode, 1)
        self.assertIn('Add to Steam', r.stdout)

    def test_not_a_steam_deck(self):
        (self.bin / 'steamos-add-to-steam').unlink()
        r = self.install()
        self.assertEqual(r.returncode, 1)
        self.assertFalse((self.home / '.local/share/elk-on-bolmso').exists())


if __name__ == '__main__':
    unittest.main()
