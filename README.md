# Fallout Solo

*Wasteland Wanderer* — a solo tabletop RPG, as an app. One Vault Dweller, one
quest, and a Pip-Boy that knows the rulebook: you press the big green button
each Round and it tells you exactly what to do next.

Built with Vite, React and TypeScript; it installs as a PWA and plays offline.
Deployed from `main` to GitHub Pages.

## Running it

```
cd app
npm install
npm run dev        # development
npm run build      # production build into dist/
npm run lint       # eslint
```

There is no unit-test suite: the play bots below are the tests. They open the
real built app in a browser and play it, which is the only way to check a game
whose rules live in the screens.

## The play bots

The app is checked by [play-bots](https://github.com/arti47/play-bots) (v1.7.0),
which opens the built app in a real browser and plays it the way a person does,
refereeing every roll against the rulebook. The adapter lives in
`app/bots/adapters/wasteland-wanderer/`.

```
cd app
npm run bots:quick     # one short session, fixed seeds — the CI gate
npm run bots           # the full campaign
npm run bots:explore   # free exploration: dead ends, page errors, sideways scrolling
npm run bots:rules     # the book's own maths: dice, worked examples, random characters
npm run bots:ui        # a picture of every screen, against an approved baseline
npm run bots:health    # saves, a new version mid-game, 20 sessions in a row, speed
npm run bots:ux        # four personas: is the app easy to use?
npm run bots:ux:all    # all 23 personas
npm run bots:trends    # what got worse since last time
```

Reports land in `app/bots/reports/` (gitignored). What is committed is the
baseline each run is judged against: `bots/approved/ui/` (the pictures that have
been looked at and accepted), `bots/saves/`, `bots/regressions.json` and
`bots/history/`.

`CLAUDE.MD` is the working log: what was built, what the bots found, and what
was deliberately left alone.
