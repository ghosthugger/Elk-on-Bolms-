# Constitution of Elk on Bolmsö

These are the basic rules for how the game may evolve. Every change to the game must follow them, whoever or whatever makes the change: a person, a coding agent or the review bot.

If a change breaks a rule, it should not be merged. If you think a rule is wrong, propose a change to this file in its own pull request instead of working around it.

## World

1. **The game takes place in the vicinity of Bolmsö.** The world is Bolmsö in Lake Bolmen, Småland, and the area around it. Minigames may teleport the player to other places.
2. **What gets built belongs on Bolmsö.** New buildings and objects look like things you could find in rural Småland, such as farms, cottages, barns, boathouses and jetties. No skyscrapers, castles or other things that don't belong there.
3. **The family's houses keep their look.** The central houses at Bollstad Hjärtstorp keep their colours and character. Don't repaint or rebuild them.
4. **Stand-in houses come from OpenStreetMap.** Until the real house data from Lantmäteriet is available, a house that a feature needs may be taken from OpenStreetMap. It will be replaced by the real data later, so don't build gameplay that depends on its exact shape.

## The player

5. **You are the elk.** The player character is always the elk, and it can't be replaced by another animal or a person. Minigames may put the elk in new situations, but it is still the elk.

## The two sides of the game

6. **Mischief stays friendly.** The GTA-style side, with smashing fences and mailboxes and running from the police, can be extended, but it must not get more violent than it is now. What the game has today is the limit: police stun guns, the kids' soft-air gun, and wolves that bite (shown with small red particles) and can catch the elk and end the run, as the "NEDLAGD" screen does. There is no gore, no person is ever killed, and there are no weapons beyond the stun guns and the soft-air gun.
7. **A peaceful elk is left alone by people.** As long as the elk isn't up to mischief, the police and villagers leave it alone. Mischief means things like smashing things or bellowing at people, and only mischief brings the police. Wolves are different: they act on instinct, are part of nature, may hunt any elk and can end a run.
8. **The family side is warm, never mean.** Nostalgic content about the family and their houses may be almost anything, as long as it is kind. It must never mock, embarrass or be mean to anyone, real or invented.
9. **Minigames are welcome, preferably from real life.** A new minigame should preferably be based on something that has actually happened, or on a habit or tradition that people really have.

## Running and changing the game

10. **It runs in the browser, also on a phone.** The game must keep working by opening the page, with no install, on both desktop and phone.
11. **The game description follows the game.** A change that adds, removes or changes gameplay or places in the world also updates `gamedescription.md` in the same pull request.
12. **Only the owner changes the constitution.** Changes to this file need the repository owner's approval.

## The code

These rules keep the game easy and safe to change, for people and for coding agents. Some older code doesn't follow rules 16 to 18 yet; the rules apply to every new change, and old code is brought in line when it is changed.

13. **Gameplay changes come with a test.** A pull request that adds or changes gameplay adds or updates a play-test in `tests/` that shows it works, and all tests pass before it is merged. A rule in this file that can be checked by playing, like rule 7, has a test.
14. **The game stays light enough for a phone.** A change must not make the game noticeably slower or heavier on an ordinary phone. The page the browser downloads (`game.html`) stays under 15 MB, and a pull request that makes it more than 1 MB bigger says why.
15. **No dependencies for the game itself.** The game stays plain JavaScript that runs straight from the page, built only by `tools/build.py`. It loads no frameworks, npm packages or scripts from other sites. Tests and tools may use what they need.
16. **Shared code lives in one place.** Things that several parts of the game need, such as collision with buildings, ground height, random numbers and the cards that ask the player something, have one implementation that the others call. Don't copy it into a new module; move it somewhere shared instead.
17. **New features get their own module.** A new feature or minigame goes in its own file in `src/`, not into `game.js` or `police.js`. A file that grows past about 1,500 lines is split the next time it changes a lot.
18. **Generated files can be rebuilt from source.** Every generated file says which script made it, and that script never reads its own earlier output. Things placed by hand, such as apples, villagers and props, live in a source file that people edit, not in generated data.
19. **Test mode is repeatable.** All randomness in gameplay goes through the random function that `?test=SEED` seeds, so a test gives the same result every time.
20. **Other players are kept safe.** The game and its server store nothing about a player beyond their chosen name, their saved elk, chat and high scores, and never store voice. Anything another player wrote is shown as text, never as HTML, and names and chat stay filtered (rule 8).
21. **Adding a new minigame should have almost no impact on the memory consumption or rendering performance of someone who never plays it.** Build heavy minigame-only resources on first use and skip inactive scenes when rendering. Keep only what the island itself needs ready in advance.
