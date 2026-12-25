/* wasteland-wanderer rulebook checks (npx play-bots rules).
 *
 * Written from *Fallout: Wasteland Wanderer*, never from the app's code, and
 * driven through the real screen.
 *
 * WHERE THE DICE ARE. This game has two of them:
 *
 *   · the Round and combat resolvers call `runSkillTest`, whose d20s come from
 *     `d20()` in src/utils/skillTest.ts. That is the hook `setDice` fills, and
 *     those resolvers report the whole roll in `data-bot=roll-result` — so the
 *     book's worked examples and edge values go through there;
 *   · the Skill Test panel behind the dice button rolls PHYSICAL dice in a 3D
 *     scene and reads the faces they land on, so no queue can reach it. Its
 *     faces are a real randomness source of their own, which is why the
 *     fairness check below rolls them rather than the engine's.
 */

const fs = require("fs");
const path = require("path");
const ref = require("./referee");

/** The served bundle's file name, which carries a content hash and so changes
 *  with every build. `data.file` takes no wildcard, unlike `mutants.file`. */
function bundlePath() {
  try {
    const dir = path.join(__dirname, "..", "..", "..", "dist-bots", "assets");
    const hit = fs.readdirSync(dir).find((f) => /^index-.*\.js$/.test(f));
    return hit ? `assets/${hit}` : null;
  } catch (_) { return null; }
}
const BUNDLE = bundlePath();

const D20 = 20;

/** Tap a control by the words on it. The app's panels render outside <main>,
 *  where `u.tap`'s label lookup cannot see them. */
async function tapByName(u, name, { optional = false, wait = 0 } = {}) {
  const b = u.page.getByRole("button", { name: new RegExp(`^${name}$`, "i") }).last();
  // A control that is on its way in needs waiting for, not counting once: the
  // Skill Test panel paints a frame or two after the button that opens it.
  if (wait) await b.waitFor({ state: "visible", timeout: wait }).catch(() => {});
  if (!(await b.count())) {
    if (optional) return false;
    const seen = await u.page.evaluate(() => (document.body.innerText || "")
      .replace(/\s+/g, " ").trim().slice(0, 160)).catch(() => "");
    throw new Error(`No control reading "${name}" on screen — on screen: ${seen}`);
  }
  await b.click({ timeout: 5000 });
  return true;
}

/** Get past "YOUR STORY BEGINS" and anything else modal.
 *
 *  closeDialogs only knows [data-bot=ack] and [aria-label=Dismiss]; the
 *  app-wide alert's only button is a plain "OK" with neither, so it sat there
 *  and every later tap landed on its backdrop. It also does not always arrive
 *  within a fixed pause, so this waits for it rather than guessing. */
async function clearTheWay(u, tries = 12) {
  let quiet = 0;
  for (let i = 0; i < tries && quiet < 2; i++) {
    const open = await u.page.evaluate(() => !!document.querySelector("[role=dialog]")).catch(() => false);
    if (!open) { quiet++; await u.wait(250); continue; }
    quiet = 0;
    await u.closeDialogs(2).catch(() => {});
    await u.page.getByRole("dialog").getByRole("button", { name: /^(OK|Proceed)$/i })
      .first().click({ timeout: 1200 }).catch(() => {});
    await u.wait(250);
  }
}

const hasRoll = (u) => u.page.getByRole("button", { name: /^Roll 2d20$/i }).count();

/** Press the one button the app tells you to press until an Action opens its
 *  resolver — the screen with the real Roll button on it. */
async function toResolver(u) {
  for (let i = 0; i < 40; i++) {
    if (await hasRoll(u)) break;
    // A fight can start before any Action does. Combat rolls its dice through
    // the same engine but has no "Roll 2d20" button, so fight it out and carry
    // on to the Action stage rather than trying to roll inside it.
    const inCombat = await u.eval(() => document.querySelector("[data-bot=vitals]")?.dataset.botCombat === "true");
    if (inCombat) {
      const foe = u.page.locator("[data-bot=foe]").first();
      if (await foe.count()) { await foe.click({ timeout: 3000 }).catch(() => {}); await u.wait(500); }
      for (const word of ["Skip the dice", "Continue", "Let them have it", "OK", "Acknowledge"]) {
        await tapByName(u, word, { optional: true }).catch(() => {});
        await u.wait(250);
      }
      continue;
    }

    const director = u.page.locator("text=DO THIS NEXT").locator("xpath=ancestor::*[self::div][1]").locator("button").first();
    if (!(await director.count())) break;
    await director.click({ timeout: 4000 }).catch(() => {});
    await u.wait(450);
    if (await hasRoll(u)) break;          // check before clearing: "Done" closes it
    for (const word of ["OK", "Acknowledge", "Continue"]) {
      await tapByName(u, word, { optional: true }).catch(() => {});
      await u.wait(200);
    }
  }
  if (!(await hasRoll(u))) {
    const seen = await u.eval(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 240));
    throw new Error(`No Action offered a Skill Test. On screen: ${seen}`);
  }
  return u.eval(() => {
    const g = document.querySelector("[data-bot=roll-go]");
    return g ? { tn: Number(g.dataset.botTn), difficulty: Number(g.dataset.botDifficulty) } : null;
  });
}

/** Roll with the dice decided in advance, and read what the screen reports. */
const readResult = (u) => u.eval(() => {
  const e = document.querySelector("[data-bot=roll-result]");
  if (!e) return null;
  const d = e.dataset;
  return {
    rolls: (d.botRolls || "").split(",").filter(Boolean).map(Number),
    tn: Number(d.botTn), crit: Number(d.botCrit),
    successes: Number(d.botSuccesses), complications: Number(d.botComplications),
    difficulty: Number(d.botDifficulty), passed: d.botPassed === "true",
  };
});

async function rollWith(u, dice) {
  // A result from an earlier roll (a fight on the way here, say) can still be
  // in the page, and reading it instead of this one quietly judges the wrong
  // dice — which is how three of these cases first "failed". Note what is there
  // before, then wait for something different.
  const stale = JSON.stringify(await readResult(u));
  await u.dice(dice.map((v) => [D20, v]));
  await tapByName(u, "Roll 2d20");

  let r = null;
  for (let i = 0; i < 24; i++) {
    await u.wait(250);
    r = await readResult(u);
    if (r && JSON.stringify(r) !== stale) break;
    r = null;
  }
  if (!r) throw new Error("The roll produced no new result on screen");

  // And prove it is the roll we asked for, rather than judging someone else's.
  const want = [...dice].sort().join(",");
  if ([...r.rolls].sort().join(",") !== want) {
    throw new Error(`Asked for dice ${dice.join(", ")} but the screen reports ${r.rolls.join(", ")} — the dice hook did not reach this roll`);
  }
  return r;
}

/** A whole test: reach a resolver, roll the dice you chose, read the result. */
async function test(u, pick) {
  const before = await toResolver(u);
  return rollWith(u, pick(before));
}

/** What the book says a roll is worth, counted independently of the app.
 *  Chapter 4: a die at or under the Target Number is one Success (p. 62); one
 *  inside the Critical range is worth two (p. 76); a natural 20 is a
 *  Complication (p. 86). */
function byTheBook(rolls, tn, crit) {
  let successes = 0, complications = 0;
  for (const r of rolls) {
    if (r <= crit) successes += 2;
    else if (r <= tn) successes += 1;
    if (r === D20) complications += 1;
  }
  return { successes, complications };
}

/** Judge a reading against the book, whatever the dice were. */
function judge(r, where) {
  const out = [];
  const want = byTheBook(r.rolls, r.tn, r.crit);
  if (r.successes !== want.successes) {
    out.push(`${where}: rolled ${r.rolls.join(", ")} against Target Number ${r.tn} (Critical ${r.crit}) — the app counted ${r.successes} Success(es), the book gives ${want.successes}`);
  }
  if (r.complications !== want.complications) {
    out.push(`${where}: rolled ${r.rolls.join(", ")} — the app counted ${r.complications} Complication(s), the book gives ${want.complications}`);
  }
  const shouldPass = want.successes >= r.difficulty;
  if (r.passed !== shouldPass) {
    out.push(`${where}: the app says ${r.passed ? "PASSED" : "FAILED"} on ${r.successes} Success(es) against Difficulty ${r.difficulty}; the book ${shouldPass ? "passes" : "fails"} it`);
  }
  return out;
}

module.exports = {
  mode: "solo",

  // play-bots hands [[sides, value], …]; this game rolls nothing but d20s.
  setDice: `(list) => { try { window.__setNextDice((list || []).filter(([s]) => s === 20).map(([, v]) => v)); } catch (_) {} }`,

  async setup(u) {
    await u.waitFor("quick-start", null, 10000);
    await u.tap("quick-start");                 // "Play now — roll everything for me"
    await u.wait(600);
    await clearTheWay(u);
  },

  dice: [
    {
      id: "physical-d20-faces",
      rule: "test.tn",
      // The dice a player actually watches: physical d20s in a 3D scene, whose
      // faces are read off where they settle. Nothing in the book makes any
      // face rarer, so every one must come up, about equally often. This is the
      // app's own physics, not a generator, so it is worth rolling for real.
      async roll(u) {
        // Six hundred rolls in a row leave the screen in every state the app
        // has: a result still up, a Complication to answer, a modal mid-fade.
        // Clear whatever is there and open the panel, and only then insist —
        // the trigger is a toggle, so pressing it twice shuts it again.
        const open = () => u.page.getByRole("button", { name: /^Initiate$/i }).count();
        for (let attempt = 0; attempt < 3 && !(await open()); attempt++) {
          await tapByName(u, "Acknowledge", { optional: true }).catch(() => {});
          await clearTheWay(u, 4);
          if (await open()) break;
          await tapByName(u, "Make a Skill Test", { optional: true, wait: 2500 }).catch(() => {});
          await u.wait(400);
        }
        await tapByName(u, "Initiate", { wait: 4000 });
        await u.wait(2500);
        const faces = await u.eval(() => {
          const m = document.body.innerText.match(/Results\s*\n\s*([0-9,\s]+)/i);
          return m ? m[1].trim().split(/\s*,\s*/).map(Number) : [];
        });
        await tapByName(u, "Acknowledge", { optional: true }).catch(() => {});
        await u.wait(200);
        return faces;
      },
      value: (faces) => faces,
      expect: { faces: D20 },
    },
  ],

  cases: [
    {
      id: "exactly-on-the-target",
      rule: "test.successes",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 62",
      // A die exactly ON the Target Number succeeds; the book's "at or under".
      run: (u) => test(u, ({ tn }) => [tn, D20]),
      expect: (r) => judge(r, "A die exactly on the Target Number"),
    },
    {
      id: "one-past-the-target",
      rule: "test.successes",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 62",
      run: (u) => test(u, ({ tn }) => [Math.min(D20 - 1, tn + 1), Math.min(D20 - 1, tn + 1)]),
      expect: (r) => judge(r, "Two dice one past the Target Number"),
    },
    {
      id: "a-natural-one-is-critical",
      rule: "test.critical",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 76",
      run: (u) => test(u, () => [1, D20 - 1]),
      expect(r) {
        const out = judge(r, "A natural 1");
        if (r.successes < 2) out.push(`A natural 1 gave ${r.successes} Success(es); a Critical Success is worth two`);
        return out;
      },
    },
    {
      id: "a-natural-twenty-complicates",
      rule: "test.complication",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 86",
      run: (u) => test(u, () => [D20, D20]),
      expect(r) {
        const out = judge(r, "Two natural 20s");
        if (r.complications !== 2) out.push(`Two natural 20s gave ${r.complications} Complication(s); each 20 is one`);
        if (r.successes !== 0) out.push(`Two natural 20s gave ${r.successes} Success(es); a 20 never succeeds`);
        return out;
      },
    },
    {
      id: "the-best-and-worst-faces",
      rule: "test.pass",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 62",
      // Two Criticals: the most a plain 2d20 test can give.
      run: (u) => test(u, () => [1, 1]),
      expect(r) {
        const out = judge(r, "Two natural 1s");
        if (r.successes !== 4) out.push(`Two Critical Successes gave ${r.successes} Success(es); two each is four`);
        return out;
      },
    },
    {
      id: "endurance-bought-later-carries-its-hp",
      rule: "level.endurance-hp",
      kind: "edge",
      cite: "Rulebook — Chapter 3, Character Creation, p. 69",
      // "Their maximum Health Points are equal to 5 + END." The creation screen
      // promises MAX HP (5 + END) in those words, then the app stored maxHp as
      // a flat number: Endurance bought with the S.P.E.C.I.A.L. Training Perk
      // raised END and left maximum HP behind. A beginner caught it — "I raised
      // END 6 to 7 at Level Up; HP stayed 11/11."
      //
      // The Perk raises whichever Attribute is highest, so one level-up may not
      // touch Endurance at all — asserting on a level-up that moved nothing is
      // how the first version of this check passed the bug it was written for.
      // So it levels up until Endurance actually moves, and only then judges.
      async run(u) {
        const sheet = () => u.eval(() => {
          const v = document.querySelector("[data-bot=vitals]");
          const sp = document.querySelector("[data-bot=special]");
          return v && sp ? { maxhp: Number(v.dataset.botMaxhp), end: Number(sp.dataset.botE) } : null;
        });

        for (let go = 0; go < 10; go++) {
          await u.tap("nav-data");
          await u.wait(350);
          // Not tapByName: it anchors the whole accessible name, and each dice
          // tool now carries a second line saying what it rolls.
          await u.page.getByRole("button", { name: /NPC \(\+1 XP\)/i }).first().click({ timeout: 4000 });
          await u.wait(400);
          await u.tap("nav-stats");
          await u.wait(350);

          const before = await sheet();
          const up = u.page.getByRole("button", { name: /LEVEL UP/i }).first();
          if (!(await up.count())) continue;
          await up.click({ timeout: 4000 });
          await u.wait(600);
          await u.page.locator('[data-bot=perk][data-bot-name*="S.P.E.C.I.A.L. Training"]')
            .first().click({ timeout: 4000 }).catch(() => {});
          await u.wait(500);
          // Taking the Perk by hand opens its pay-off: "Raise one S.P.E.C.I.A.L.
          // by 1". Choose Endurance, which is the whole point of this check —
          // the first version dismissed this panel and so never raised it.
          const pickE = u.page.getByRole("button", { name: /^E \d+$/ }).first();
          if (await pickE.count()) await pickE.click({ timeout: 4000 }).catch(() => {});
          await u.wait(500);
          await clearTheWay(u, 6);
          await u.wait(300);
          const after = await sheet();
          if (before && after && after.end > before.end) return { before, after };
        }
        return { before: null, after: null };
      },
      expect({ before, after }) {
        if (!before || !after) {
          return ["Ten level-ups never raised Endurance, so this rule was not exercised"];
        }
        const gained = after.end - before.end;
        const moved = after.maxhp - before.maxhp;
        if (moved !== gained) {
          return [
            `Endurance went ${before.end} → ${after.end} (+${gained}) but maximum HP went ` +
            `${before.maxhp} → ${after.maxhp} (${moved >= 0 ? "+" : ""}${moved}); the book makes maximum ` +
            `HP 5 + END, so the two move together`,
          ];
        }
        return [];
      },
    },
    {
      id: "the-difficulty-does-not-move",
      rule: "test.difficulty-frozen",
      kind: "edge",
      cite: "Rulebook — Chapter 4, How to Play, p. 62",
      async run(u) {
        const before = await toResolver(u);
        const after = await rollWith(u, [1, D20]);
        return { ...after, askedDifficulty: before.difficulty, askedTn: before.tn };
      },
      expect(r) {
        const out = [];
        if (r.difficulty !== r.askedDifficulty) {
          out.push(`The test was offered at Difficulty ${r.askedDifficulty} and reported at ${r.difficulty}; resolving it moved its own target`);
        }
        if (r.tn !== r.askedTn) {
          out.push(`The test was offered against Target Number ${r.askedTn} and reported against ${r.tn}`);
        }
        return out;
      },
    },
  ],

  // A fresh Dweller, rolled through the screen, as many times as asked.
  random: [
    {
      id: "a-legal-dweller",
      rule: "create.hp",
      rules: ["create.supplies", "create.level", "create.ap-start", "create.special",
              "create.luck-points", "create.skills", "create.quest"],
      async make(u) {
        await u.eval(() => { try { localStorage.clear(); } catch (_) {} });
        // Go to the entry, never reload: this check ends on a deep route like
        // /data, and the harness' static server answers those with a literal
        // 404 rather than the app's own fallback.
        await u.page.goto(new URL("/index.html", u.page.url()).href, { waitUntil: "domcontentloaded" });
        await u.waitFor("quick-start", null, 10000);
        await u.tap("quick-start");
        await u.wait(900);
        await u.closeDialogs(3).catch(() => {});
        await u.wait(300);
        const vitals = await u.read("vitals");
        await u.tap("nav-stats").catch(() => {});
        await u.wait(400);
        const special = await u.read("special");
        const skills = await u.read("skills");
        await u.tap("nav-data").catch(() => {});
        await u.wait(400);
        const quest = await u.read("quest");
        return { vitals, special, skills, quest };
      },
      check({ vitals: v, special, skills, quest }) {
        const out = [];
        if (!v) return ["The new Dweller showed no vitals at all"];
        const n = (x) => (x === undefined || x === null || x === "" ? null : Number(x));
        // Chapter 3: what the book hands every Dweller leaving the Vault.
        if (n(v.hpmax) !== null && n(v.hpmax) < 9) out.push(`Max HP ${v.hpmax}; HP is 5 + Endurance and Endurance is at least 4, so at least 9`);
        if (n(v.supplies) !== 2) out.push(`${v.supplies} Supplies; the book grants exactly 2`);
        if (n(v.level) !== 1) out.push(`Level ${v.level}; a new Dweller starts at 1`);
        if (n(v.ap) !== 0) out.push(`${v.ap} AP; AP is earned in play and starts at 0`);
        if (special) {
          const made = ref.creation(special, v);
          out.push(...made.special.map((f) => f.message), ...made.luck.map((f) => f.message));
        }
        if (skills) out.push(...ref.skills(skills).map((f) => f.message));
        if (quest) out.push(...ref.quest(quest).map((f) => f.message));
        out.push(...ref.vitals(v).map((f) => f.message));
        return out;
      },
    },
  ],

  // Numbers in the game's data: change one and a check above must notice.
  // `file` is a path the BROWSER asks for, so these match the built bundle —
  // the same discipline the mutants follow (see mutants.js).
  data: [
    // Chapter 3, p. 69 — creation grants exactly 2 Supplies. Every Dweller the
    // random check rolls shows its Supplies, so changing this is always caught.
    //
    // The Goal table was tried here too (one row per d20 result, p. 148) and
    // dropped: moving a row's number only shows when a character happens to
    // roll the number that was vacated, about one in twenty, so it reported
    // "nothing notices" rather than finding anything. A planted change worth
    // keeping is one a check catches every time.
    ...(BUNDLE ? [{ file: BUNDLE, pattern: "rads:0,supplies:(2),caps:0", count: 1 }] : []),
  ],
};

// Shared with the UI checks, so both suites reach a roll and a fight the same way.
module.exports.helpers = { tapByName, toResolver, rollWith, hasRoll, clearTheWay };
