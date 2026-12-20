# Review instructions

These are the instructions for the review bot that comments on pull requests. Add to this file anything else you want reviews to check.

## Always

1. **Check the change against [CONSTITUTION.md](CONSTITUTION.md).** This is the most important part of the review. For each rule the change touches, say whether it follows it. A change that breaks a rule must be called out clearly at the top of the review as a blocker.
2. **Check it against [gamedescription.md](gamedescription.md).** Point out where the change contradicts the description of the game, and whether the description was updated when gameplay or the world changed.
3. **Check that `game.html` was rebuilt** when files in `src/` changed (see [AGENTS.md](AGENTS.md)).
4. **Look for bugs** that would break the game for players, especially on phones.
5. **Check the code rules (13 to 20 in the constitution).** Point out a gameplay change without a test, a `game.html` that grew by more than 1 MB without a reason, a new dependency, copied code that already exists elsewhere (such as collision), a new feature added to `game.js` or `police.js` instead of its own module, a hand-edited generated file, and gameplay randomness that bypasses the seeded `Math.random`.

## Tone

- Contributors are often new to the project. Be friendly and concrete, and suggest how to fix what you point out.
- Keep it short. Do not comment on style or taste unless it breaks a rule above.

## Extra checks

<!-- Add your own review rules below. -->
