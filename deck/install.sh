#!/bin/bash
# Puts Elk on Bolmsö in the Steam library of a Steam Deck. Run it in Desktop Mode (see deck/index.html):
#   curl -fsSL https://ghosthugger.github.io/Elk-on-Bolms-/deck/install.sh | bash
# It needs no password and can be run again. It
#   1. installs Firefox for this user, unless the Deck already has it, and lets it see the controls,
#   2. makes a shortcut that opens the game full screen, in a Firefox profile of its own,
#   3. adds the shortcut to Steam,
#   4. chooses a gamepad layout for it, because a mouse-and-keyboard layout hides the sticks from the browser.
# To remove it all: take the game out of the Steam library and delete the files in $APP, $ENTRY and $PROFILE.

GAME='https://ghosthugger.github.io/Elk-on-Bolms-/?deck'
NAME='Elk on Bolmso'   # plain letters: Steam files the controller layout under the name in small letters
FIREFOX=org.mozilla.firefox
APP="$HOME/.local/share/elk-on-bolmso"
ENTRY="$HOME/.local/share/applications/elk-on-bolmso.desktop"
PROFILE="$HOME/.var/app/$FIREFOX/elk-on-bolmso"
STEAM="$HOME/.local/share/Steam"
TICK="${ELK_TICK:-1}"   # seconds between looks when waiting (the test waits less)

say() { printf '\n\033[1;33m%s\033[0m\n' "$1"; }
stop() { printf '\n\033[1;31m%s\033[0m\n' "$1"; exit 1; }
wait_for() { local n=$1; shift; while ! "$@"; do ((n-- > 0)) || return 1; sleep "$TICK"; done; }
steam_runs() { pgrep -x steam >/dev/null; }
steam_stopped() { ! steam_runs; }
in_library() { grep -qsaF "$NAME" "$STEAM"/userdata/*/config/shortcuts.vdf; }

install_firefox() {
  if ! flatpak info "$FIREFOX" >/dev/null 2>&1; then
    say 'Hämtar Firefox. Det kan ta några minuter…'
    flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo &&
      flatpak install --user -y --noninteractive flathub "$FIREFOX" || stop 'Firefox gick inte att hämta. Är Decken på nätet? Prova igen.'
  fi
  flatpak override --user --filesystem=/run/udev:ro "$FIREFOX"   # older versions can't see the controls without this
}

make_shortcut() {
  mkdir -p "$APP" "$PROFILE" "$(dirname "$ENTRY")"
  # straight to the game: no welcome pages or questions, and sound from the start
  cat > "$PROFILE/user.js" <<'PREFS'
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
user_pref("full-screen-api.warning.timeout", 0);
user_pref("media.autoplay.default", 0);
PREFS
  cat > "$APP/start.sh" <<START
#!/bin/bash
exec flatpak run $FIREFOX --no-remote --profile "$PROFILE" --kiosk "$GAME"
START
  chmod +x "$APP/start.sh"
  cat > "$ENTRY" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$NAME
Exec="$APP/start.sh"
Icon=$FIREFOX
Categories=Game;
DESKTOP
  chmod +x "$ENTRY"
}

add_to_steam() {
  in_library && return
  if ! steam_runs; then (steam -silent >/dev/null 2>&1 &); wait_for 60 steam_runs; sleep "$((TICK * 15))"; fi
  steamos-add-to-steam "$ENTRY" >/dev/null 2>&1
  wait_for 30 in_library
}

# Steam keeps the chosen layouts in memory and writes them when it closes, so it has to be closed here
choose_layout() {
  if steam_runs; then steam -shutdown >/dev/null 2>&1; wait_for 60 steam_stopped || return 1; fi
  python3 - "$STEAM" "$NAME" <<'PY'
import pathlib, shutil, sys
steam, name = pathlib.Path(sys.argv[1]), sys.argv[2].lower()
templates = steam / 'controller_base' / 'templates'
found = [f for pattern in ('controller_neptune_gamepad*mouse*.vdf', 'controller_neptune_gamepad*.vdf') for f in sorted(templates.glob(pattern))]
if not found:
    sys.exit(1)
entry = f'\t"{name}"\n\t{{\n\t\t"template"\t\t"{found[0].name}"\n\t}}\n'
done = False
for config in (steam / 'steamapps/common/Steam Controller Configs').glob('[0-9]*/config'):
    file = config / 'configset_controller_neptune.vdf'
    text = file.read_text(encoding='utf-8') if file.exists() else '"controller_config"\n{\n}\n'
    if f'"{name}"' in text.lower():   # already chosen, perhaps by the player: leave it alone
        done = True
        continue
    end = text.rstrip().rfind('}')
    if not text.lstrip().startswith('"controller_config"') or end < 0 or text.count('{') != text.count('}'):
        continue   # not the file we know: don't touch it
    if file.exists():
        shutil.copy2(file, file.with_name(file.name + '.before-elk'))
    new = file.with_name(file.name + '.new')
    new.write_text(text[:end] + entry + text[end:], encoding='utf-8')
    new.replace(file)
    done = True
sys.exit(0 if done else 1)
PY
}

main() {
  [ "$(id -u)" != 0 ] || stop 'Kör utan sudo.'
  for c in flatpak steam steamos-add-to-steam python3; do
    command -v "$c" >/dev/null || stop "Det här fungerar bara på en Steam Deck med SteamOS ($c saknas)."
  done
  say 'Älgen på Bolmsö installeras. Steam stängs en stund på vägen.'
  install_firefox
  make_shortcut
  say 'Lägger till spelet i Steam…'
  add_to_steam || stop "Steam tog inte emot spelet. Öppna startmenyn, Spel, högerklicka på $NAME och välj Add to Steam."
  if choose_layout; then
    say 'Klart! Dubbelklicka på "Return to Gaming Mode" på skrivbordet.'
  else
    say 'Nästan klart! Dubbelklicka på "Return to Gaming Mode" på skrivbordet.'
    echo 'En sak kvar i spelläget: öppna spelets sida, tryck på handkontrollsikonen och välj mallen Gamepad with Mouse Trackpad.'
  fi
  echo "Spelet heter $NAME och ligger i biblioteket under Non-Steam."
}
main "$@"
