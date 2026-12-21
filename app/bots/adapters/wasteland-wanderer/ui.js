/* wasteland-wanderer UI checks (npx play-bots ui): every screen a player can
 * reach, opened the way a player opens it, then looked at — in light and dark,
 * on a phone and a desktop, on odd screens and with longer words.
 *
 * The rolls are driven with the dice already decided, through the same helpers
 * the rulebook checks use, so "a roll before" and "a roll after" are the same
 * roll every run instead of a fresh one each time.
 */
const { helpers } = require("./rulebook");
const { tapByName, toResolver, rollWith } = helpers;

/** The 3D dice settle on physics and on the clock, so they never look the same
 *  twice. Nothing else is masked: `.crt-overlay` was in here and it is a
 *  full-screen scanline layer, so masking it painted over every picture and
 *  left nothing to look at. */
const ALWAYS_MASK = ["canvas"];

const tab = (tag) => async (u) => { await u.tap(tag); await u.wait(500); };

module.exports = {
  mode: "solo",
  mask: ALWAYS_MASK,

  // One Dweller, rolled once; every screen below opens with that same save.
  async setup(u) {
    await u.waitFor("quick-start", null, 10000);
    await u.tap("quick-start");
    await u.wait(1000);
    await u.closeDialogs(3).catch(() => {});
    await u.wait(400);
  },

  screens: [
    {
      name: "First run",
      storage: false,                 // before there is any Dweller at all
      open: async (u) => { await u.waitFor("quick-start", null, 10000); await u.wait(400); },
    },
    { name: "Round — the play screen", open: tab("nav-round") },
    { name: "Character sheet", open: tab("nav-stats") },
    { name: "Gear", open: tab("nav-gear") },
    { name: "Data and settings", open: tab("nav-data") },
    { name: "Map", open: tab("nav-map") },
    { name: "Journal", open: tab("nav-journal") },
    { name: "Codex — the rulebook", open: tab("nav-codex") },
    {
      name: "Skill Test panel",
      open: async (u) => { await u.tap("skill-test"); await u.wait(600); },
    },
    {
      name: "A roll — before the result",
      // The resolver, dice already queued, waiting on the Roll button.
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        await toResolver(u);
        await u.dice([[20, 1], [20, 20]]);
        // The resolver opens below the fold on a phone; bring the button the
        // picture is named for into the shot.
        await u.page.getByRole("button", { name: /Roll 2d20/i }).first()
          .scrollIntoViewIfNeeded().catch(() => {});
        await u.wait(300);
      },
    },
    {
      name: "A roll — after the result",
      // The same dice every run: a Critical and a Complication together.
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        await toResolver(u);
        await rollWith(u, [1, 20]);
        await u.wait(400);
      },
    },
    {
      name: "A fight",
      // A player reaches a fight through the Round loop: walk the Director on
      // to the Encounter stage, call the scene dangerous, then take the fight.
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        const atEncounter = () => u.eval(() =>
          /YOU ARE IN DANGER|LOOKS SAFE/.test(document.body.innerText));
        for (let i = 0; i < 12 && !(await atEncounter()); i++) {
          const director = u.page.locator("text=DO THIS NEXT")
            .locator("xpath=ancestor::div[1]").locator("button").first();
          if (!(await director.count())) break;
          await director.click({ timeout: 4000 }).catch(() => {});
          await u.wait(500);
        }
        const makeDangerous = u.page.getByRole("button", { name: "Dangerous", exact: true });
        if (await makeDangerous.count()) {
          await makeDangerous.first().click({ timeout: 4000 }).catch(() => {});
          await u.wait(400);
        }
        const fight = u.page.locator("[data-bot=encounter-fight]");
        if (await fight.count()) {
          await fight.first().click({ timeout: 4000 }).catch(() => {});
        }
        await u.wait(800);
      },
    },
  ],

  accept: [
    { kind: "main-varies", why: "the Round screen's main action is the Director's button, which deliberately changes its words and colour with the move it is offering" },
  ],
};
