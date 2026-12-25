/* wasteland-wanderer adapter for play-bots — *Fallout: Wasteland Wanderer*, a SOLO tabletop RPG.
   One player, no GM, no shared device: the only mode is solo, and there is no `network(mode)`.

   The app is a Vite SPA served under /fallout-solo/ on Pages, so the bots play a root-based build
   (`npm run build:bots` → dist-bots), which the `bots` scripts make before every run.

   How the bots play: the app has a Director — one control that names the single best next move and
   performs it when tapped. That is how a person plays, so the bots press it too, which exercises
   the Director on every beat as well as the screens behind it. */
const F = require("./flows");
const ref = require("./referee");
const ux = require("./ux");
const rules = require("./rules");
const mutants = require("./mutants");
const rulebook = require("./rulebook");
const ui = require("./ui");
const understand = require("./understand");

const MODES = ["solo"];

module.exports = {
  name: "wasteland-wanderer",
  appRoot: "dist-bots",         // root-based build; `npm run build:bots` writes it
  entry: "/index.html",
  viewport: { width: 390, height: 844 },
  blockRoutes: ["**/fonts.googleapis.com/**", "**/fonts.gstatic.com/**"],
  modes: MODES,
  quickModes: MODES,
  // The quick profile is the CI gate AND what `play-bots mutate` plays, so it
  // has to reach a fight: at 16 beats it never did, which left every combat
  // rule unexercised and every combat mutant "missed" for want of ever being
  // tried. 36 beats reaches combat reliably on the fixed seeds.
  quick: { sessions: 1, scenes: 3, beats: 12 },
  full: { sessions: 3, scenes: 3, beats: 14 },
  modeLabel: () => "Solo (1 Vault Dweller)",
  seats: () => [{ role: "player", seat: 1 }],
  network: () => null,          // solo game, one device

  // No initScript. This used to clear localStorage "so a session is
  // reproducible from its seed", but play-bots opens a fresh browser context
  // for every run, so there is never anything to clear — and the clearing cost
  // real coverage: it wiped the saved game the health checks restore, and fired
  // again whenever a check opened a new context mid-run, which is what
  // "a saved game doesn't open cleanly" and "play couldn't carry on after the
  // new version" were both reporting. Removed rather than guarded: a hook that
  // only ever destroys state the harness just set up has no job here.

  // The core's names → this app's tags.
  screenMap: {
    "dialog-close": { css: "[data-bot=ack], [aria-label='Dismiss']" },
    "nav-stats": { css: "nav a[href$='/stats']" },
    "nav-round": { css: "nav a[href$='/round']" },
    "nav-data": { css: "nav a[href$='/data']" },
    "nav-gear": { css: "nav a[href$='/inventory']" },
    "nav-map": { css: "nav a[href$='/map']" },
    "nav-journal": { css: "nav a[href$='/journal']" },
    "nav-codex": { css: "nav a[href$='/codex']" },
    // The Skill Test panel: the one place a test can be set up exactly, which
    // is how the rulebook checks drive the book's worked examples.
    "skill-test": { css: '[aria-label="Make a Skill Test"]' },
    "diff-up": { css: '[aria-label="Raise the Difficulty"]' },
    "diff-down": { css: '[aria-label="Lower the Difficulty"]' },
  },

  // What each play style leans towards in this game.
  styleHints: {
    fighter:  { prefer: ["Fight", "Scavenge"], target: "highest-threat" },
    caster:   { prefer: ["Explore", "Meet"], target: "highest-threat" },
    cautious: { prefer: ["Rest", "Patch Up", "Find Supplies"], target: "lowest-threat" },
    chaos:    { prefer: ["Fight", "Trade", "Scavenge"], target: "highest-threat" },
  },

  async setup(ctx) {
    const p = ctx.bots.find((b) => b.role === "player");
    // Character creation is seven stages; the app can roll a legal Dweller in one tap.
    await ctx.act(p, "roll a Vault Dweller and leave the Vault", async () => {
      await ctx.screen.waitFor("quick-start", null, 6000);
      await ctx.need(p, "quick-start", null, "Start a character:");
      // "YOUR STORY BEGINS" introduces the Dweller and their quest, and it
      // does not always arrive within a fixed pause: after a mid-run reload
      // (the health bots' "a new version mid-game") it came up AFTER the one
      // closeDialogs here, sat over the Director, and the next beat read the
      // screen as having nothing to do. So wait for it rather than guess.
      let quiet = 0;
      for (let i = 0; i < 14 && quiet < 3; i++) {
        await F.wait(ctx, 350);
        const open = await ctx.screen.page.evaluate(() => !!document.querySelector("[role=dialog]")).catch(() => false);
        if (open) {
          quiet = 0;
          await ctx.screen.closeDialogs(3);
          // closeDialogs only knows [data-bot=ack] and [aria-label=Dismiss],
          // and the app-wide alert's only button is a plain "OK" with neither.
          // Press it by what it says, the way a person does.
          await ctx.screen.page.getByRole("dialog").getByRole("button", { name: /^(OK|Proceed)$/i })
            .first().click({ timeout: 1500 }).catch(() => {});
          continue;
        }
        // Three clear looks in a row before moving on: the dialog does not
        // always arrive in the same beat, and leaving it up stalls the run.
        if (await F.vitals(ctx)) quiet++;
      }
      await ctx.screen.closeDialogs(3);
      await F.wait(ctx, 400);
      const v = await F.vitals(ctx);
      if (!v) { await ctx.find("stall", "No vitals after character creation — the game never started", "", p); return; }
      ctx.log(p, `Level ${v.level}, HP ${v.hp}/${v.hpmax}, ${v.supplies} Supplies, Round ${v.round}`);
      // What the book promises a Dweller walks out of the Vault with (pg.61-69).
      // Reported through verify so the coverage matrix counts them as exercised.
      await ctx.verify(p, "create.hp", Number(v.hpmax) < 9
        ? [{ message: `A new Dweller has only ${v.hpmax} max HP; HP is 5 + Endurance, and Endurance is at least 4, so at least 9` }] : []);
      await ctx.verify(p, "create.supplies", Number(v.supplies) !== 2
        ? [{ message: `A new Dweller starts with ${v.supplies} Supplies; the book grants exactly 2` }] : []);
      await ctx.verify(p, "create.level", Number(v.level) !== 1
        ? [{ message: `A new Dweller starts at Level ${v.level}; the book starts at 1` }] : []);
      await ctx.verify(p, "create.ap-start", Number(v.ap) !== 0
        ? [{ message: `A new Dweller starts with ${v.ap} AP; AP is earned in play and starts at 0` }] : []);

      // The S.P.E.C.I.A.L. spread and the Luck Points it buys, from the sheet.
      await ctx.screen.tap("nav-stats", { timeout: 800 }).catch(() => {});
      const sp = await ctx.screen.read("special");
      if (sp) {
        const made = ref.creation(sp, v);
        await ctx.verify(p, "create.special", made.special);
        await ctx.verify(p, "create.luck-points", made.luck);
      }
      const sk = await ctx.screen.read("skills");
      if (sk) await ctx.verify(p, "create.skills", ref.skills(sk));
      // The Main Quest the Dweller walked out with: a Goal and a Blocker the
      // book actually has, not a placeholder (see create.quest in rules.js).
      await ctx.screen.tap("nav-data", { timeout: 800 }).catch(() => {});
      await F.wait(ctx, 400);
      const q = await ctx.screen.read("quest");
      if (q) {
        ctx.log(p, `Main Quest: ${q.goal} — blocked by ${q.blocker}`);
        await ctx.verify(p, "create.quest", ref.quest(q));
      } else {
        await ctx.find("stall", "The Data tab shows no Main Quest for a new Dweller", "", p);
      }
      // Kept for the Level Up check: the Perk picker covers the sheet, so the
      // attributes cannot be read while it is open.
      if (sp) p._special = sp;
      // Back to the Round tab, where play happens.
      await ctx.screen.tap("nav-round", { timeout: 800 }).catch(() => {});
      await F.wait(ctx, 400);
    });
  },

  async playSession(ctx, si) {
    const p = ctx.bots.find((b) => b.role === "player");
    const beats = ctx.opts.beats * ctx.opts.scenes;
    let lastRound = null;
    for (let k = 0; k < beats; k++) {
      const ok = await ctx.act(p, `beat ${k + 1} of session ${si + 1}`, () => F.beat(ctx, p));
      if (!ok) break;
      const v = await F.vitals(ctx);
      if (v && v.round !== lastRound) { ctx.log(p, `— Round ${v.round}, Day ${v.day}, Square ${v.sector} —`); lastRound = v.round; }
    }
  },

  // Organic play is over. Two rules cover branches the dice almost never
  // deal, so now the bots seed the save and play those branches on purpose
  // (see "scenarios" in flows.js for why this runs last).
  async finish(ctx) {
    const p = ctx.bots.find((b) => b.role === "player");
    await F.scenarios(ctx, p);
  },

  // The story the bots wrote, for the report.
  async story(ctx) {
    const v = await F.vitals(ctx);
    if (!v) return [];
    return [{
      kind: "summary",
      text: `Survived ${Number(v.round) - 1} Round(s) to Day ${v.day}. ` +
            `Level ${v.level}, ${v.xp} XP unspent, HP ${v.hp}/${v.hpmax}` +
            `${Number(v.rads) > 0 ? `, ${v.rads} Rads` : ""}, ` +
            `${v.supplies} Supplies and ${v.caps} Stack(s) of Caps, on Square ${v.sector}.`,
    }];
  },

  // The rulebook, rule by rule, and the planted bugs that prove the checks bite.
  rules,
  mutants,
  // What the book says, checked through the real screen (npx play-bots rules).
  rulebook,
  // Every screen, looked at (npx play-bots ui).
  ui,
  // Every screen, and the moments of a real game, through the eyes of somebody
  // who has never played (npx play-bots understand).
  understand,

  // Checked after every action the bots take.
  async invariants(ctx) {
    const out = [];
    const v = await F.vitals(ctx);
    const found = ref.vitals(v);
    // Count every vitals rule as exercised: they are re-derived on every action.
    for (const id of ref.VITALS_RULES) {
      await ctx.verify(null, id, found.filter((f) => f.rule === id));
    }
    const wide = await ctx.page
      .evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      .catch(() => 0);
    if (wide > 2) out.push({ message: `The page scrolls sideways (${wide}px)` });
    return out;
  },

  // Is the app easy to use? (npx play-bots ux — see ux.js.)
  ux,

  // The AI player's driver.
  drive: {
    route: "() => (location.pathname.split('/').filter(Boolean).pop() || 'stats')",
    stateLines: `() => {
      const v = document.querySelector('[data-bot=vitals]');
      if (!v) return ['No character yet — press "Play now — roll everything for me".'];
      const d = v.dataset;
      const step = document.querySelector('[data-bot=next-step]') || document.querySelector('[data-bot=next-step-note]');
      const foes = [...document.querySelectorAll('[data-bot=foe]')]
        .map((f) => f.dataset.botName + ' (Threat ' + f.dataset.botThreat + ')');
      return [
        'Round ' + d.botRound + ', Day ' + d.botDay + ', Square ' + d.botSector + ' — stage: ' + d.botStage,
        'HP ' + d.botHp + '/' + d.botHpmax + (Number(d.botRads) ? '  Rads ' + d.botRads : '') +
          '   AP ' + d.botAp + '/' + d.botApmax + '   LP ' + d.botLp + '/' + d.botLpmax,
        'Level ' + d.botLevel + ', ' + d.botXp + ' XP   ' + d.botSupplies + ' Supplies, ' + d.botCaps + ' Caps',
        d.botCombat === 'true' ? 'IN COMBAT — ' + (foes.join(', ') || 'no foes left') : (d.botDanger === 'true' ? 'In danger.' : 'Safe.'),
        step ? 'Do this next: ' + (step.textContent || '').replace(/\\s+/g, ' ').trim() : 'No suggestion on screen.',
      ];
    }`,
  },
};
