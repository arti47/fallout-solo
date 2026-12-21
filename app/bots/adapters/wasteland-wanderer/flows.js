/* wasteland-wanderer flows — how a bot does each thing in the app, through the screen map only
   (taps and reads, never the app's own code). The session script in index.js strings these
   together.

   The app has a Director: one big "do this next" control that names the single best next move and
   performs it when tapped. That is how a person is meant to play, so it is how the bots play —
   which also means the bots exercise the Director itself on every beat. */

const ref = require("./referee");

const wait = (ctx, ms = 120) => ctx.page.waitForTimeout(ms);

/** The header's readings: HP, AP, LP, Supplies, Caps, Level, XP, Round, stage… */
const vitals = (ctx) => ctx.screen.read("vitals");

/** Reads the header and, while the Dweller is still standing, remembers the
 *  Injury count — the baseline for "reaching 0 HP also Suffers an Injury". */
async function watch(ctx, bot) {
  const v = await vitals(ctx);
  if (v && Number(v.hp) > 0) bot._upInjuries = v.injuries;
  return v;
}

/** At 0 HP the Death panel covers everything, combat included (pg.97): the
 *  player decides whether this Injury kills them. A bot keeps the story going —
 *  it lives on, or spends every Luck Point on a Miraculous Escape. Returns true
 *  if it handled a death screen. */
async function survive(ctx, bot) {
  if (await ctx.screen.has("death-wake")) {
    const e = await ctx.screen.read("death-wake");
    ctx.log(bot, `miraculous escape: ${(e && e.text) || "wakes"}`);
    await ctx.screen.tap("death-wake");
    await wait(ctx, 500);
    return true;
  }
  if (!(await ctx.screen.has("death-live"))) return false;

  // Living on restores a single HP, so in a fight the next blow puts you
  // straight back here. Grit it out once or twice, then take the Miraculous
  // Escape the rules keep for exactly this (pg.97/218) rather than loop.
  bot._revives = (bot._revives || 0) + 1;
  const hurtBefore = bot._upInjuries;
  const canEscape = (await ctx.screen.all("death-escape")).some((b) => !b.disabled);
  let escaped = false;
  if ((bot.style === "cautious" || bot._revives >= 3) && canEscape) {
    ctx.log(bot, "down to 0 HP — spends all Luck on a Miraculous Escape");
    await ctx.screen.tap("death-escape");
    escaped = true;
  } else {
    ctx.log(bot, "down to 0 HP — lives on");
    await ctx.screen.tap("death-live");
  }
  await wait(ctx, 600);
  // One Miraculous Escape result is not an escape at all: "This Is It…"
  // (19-20, pg.218) ends the story, and the panel then offers the Epilogue
  // rather than "Wake Up…". Staying at 0 HP is correct there, so the rule
  // only applies when the Dweller actually lived.
  if (escaped && !(await ctx.screen.has("death-wake"))) {
    ctx.log(bot, 'the Miraculous Escape rolled "This Is It…" — the story ends here');
    return true;
  }
  const v = await vitals(ctx);
  // Surviving must leave you alive (pg.97/218).
  await ctx.verify(bot, "health.survive",
    v && Number(v.hp) <= 0 ? [{ type: "rules", message: `Survived the Injury but HP is still ${v.hp}` }] : []);
  // …and reaching 0 HP Suffers an Injury (pg.227). The count rides in the
  // header, which stays on screen behind the Death panel — the character
  // sheet does not.
  if (hurtBefore != null && v) await ctx.verify(bot, "health.injury", ref.injuryTaken(hurtBefore, v.injuries));
  return true;
}

/** Clear whatever a resolved action left on screen (results, confirmations). */
async function settleScreen(ctx, bot, max = 4) {
  for (let i = 0; i < max; i++) {
    if (await ctx.screen.has("ack")) { await ctx.screen.tap("ack"); await wait(ctx, 150); continue; }
    if (await ctx.screen.has("rest-go")) { await ctx.screen.tap("rest-go"); await wait(ctx, 150); continue; }
    return;
  }
}

/** Referee one resolved test, counting every rule the re-derivation covers. */
async function refereeRoll(ctx, bot, r) {
  const found = ref.roll(r);
  for (const id of ref.ROLL_RULES) {
    await ctx.verify(bot, id, found.filter((f) => f.rule === id));
  }
}

/** Roll a Skill Test that is open on screen, then referee the result. */
async function resolveTest(ctx, bot) {
  if (!(await ctx.screen.has("roll-go"))) return false;
  const go = await ctx.screen.read("roll-go");          // the Difficulty you are about to face
  await ctx.need(bot, "roll-go", null, "Roll a Skill Test:");
  await ctx.screen.waitFor("roll-result", null, 2500);
  let r = await ctx.screen.read("roll-result");
  if (r) {
    ctx.log(bot, `rolled ${r.rolls} vs TN ${r.tn} (Difficulty ${r.difficulty}) → ${r.passed === "true" ? "passed" : "failed"}`);
    // 1 AP re-rolls the worst die (pg.146). Buy it whenever it is offered —
    // this is also the path the old Difficulty-freeze bug lived on, since a
    // re-roll re-judges the result.
    if (await ctx.screen.has("reroll")) {
      const was = await ctx.screen.read("reroll");
      const apBefore = (await vitals(ctx)).ap;
      await ctx.screen.tap("reroll");
      await wait(ctx, 500);
      const now = await ctx.screen.read("roll-result");
      const apAfter = (await vitals(ctx)).ap;
      ctx.log(bot, `spent 1 AP to re-roll: ${was && was.rolls} → ${now && now.rolls}`);
      await ctx.verify(bot, "test.ap-reroll", ref.reroll(was && was.rolls, { ...now, apmax: (await vitals(ctx)).apmax }, apBefore, apAfter));
      // The Test does not change, so its Difficulty must survive the re-roll.
      if (now) await ctx.verify(bot, "test.difficulty-frozen",
        ref.difficultyFrozen(r.difficulty, now.difficulty, `${r.action || "A test"} (after an AP re-roll)`));
      r = now || r;
    }
    await refereeRoll(ctx, bot, r);
    // The Difficulty the result reports must be the one the roll faced (pg.62).
    await ctx.verify(bot, "test.difficulty-frozen",
      ref.difficultyFrozen(go && go.difficulty, r.difficulty, r.action || "A test"));
  }
  await settleScreen(ctx, bot);
  return true;
}

/** Fight through whatever combat is on screen until it ends or we run out of patience.
 *  Some foes bring friends (Feral Ghouls, First Generation Synths), so a fight can outlast any
 *  patience by design. A player facing that walks away, and so does a bot: once the foes stop
 *  thinning out it switches to Talk Down or Flee, which the rules offer for exactly this. */
async function fight(ctx, bot, maxTurns = 60) {
  let bestCount = Infinity;      // fewest foes seen so far
  let sinceProgress = 0;         // turns since that number last dropped
  let bailing = false;
  // Not every way out is open: the Dead End Combat State forbids Retreat, and
  // Feral foes cannot be De-escalated. Work through them rather than betting on
  // one, and go back to swinging if none of them land.
  const ways = ["Retreat", "De-escalate", "Slaughter"];
  let wayIndex = 0;
  bot._revives = 0;                 // patience for being knocked down, per fight
  for (let turn = 0; turn < maxTurns; turn++) {
    const v = await watch(ctx, bot);
    if (!v || v.combat !== "true") return;

    // Dropping to 0 HP mid-fight puts the Death panel over the board.
    if (await survive(ctx, bot)) continue;

    // The spotlight modals own the screen while they are up, newest first.
    if (await ctx.screen.has("endure-go")) {
      await ctx.screen.tap("endure-go");
      await wait(ctx, 600);
      // Endure's Difficulty is the Damage Suffered (pg.126), and its dice are
      // refereed like any other test.
      const e = await ctx.screen.read("endure-result");
      if (e) {
        ctx.log(bot, `endured ${e.damage} damage at difficulty ${e.difficulty}: ${e.rolls} → ${e.passed === "true" ? "soaked" : "taken"}`);
        await ctx.verify(bot, "health.endure", ref.endure(e));
      }
      continue;
    }
    if (await ctx.screen.has("complication")) {
      const opts = await ctx.screen.all("complication");
      const pick = ctx.intent(bot, opts.map((o) => o.option)) || opts[0].option;
      await ctx.screen.tap("complication", { where: { option: pick } });
      ctx.log(bot, `complication: ${pick}`);
      await wait(ctx, 500);
      continue;
    }
    if (await ctx.screen.has("combat-continue")) {
      // Spending 1 AP re-rolls the worst die (pg.146). No bot ever bought one,
      // so the rule went untested; buy it whenever it is on offer and check
      // what came back.
      if (await ctx.screen.has("reroll")) {
        const was = await ctx.screen.read("reroll");
        const apBefore = (await vitals(ctx)).ap;
        await ctx.screen.tap("reroll");
        await wait(ctx, 600);
        const now = await ctx.screen.read("roll-result");
        const apAfter = (await vitals(ctx)).ap;
        ctx.log(bot, `spent 1 AP to re-roll: ${was && was.rolls} → ${now && now.rolls}`);
        await ctx.verify(bot, "test.ap-reroll", ref.reroll(was && was.rolls, { ...now, apmax: (await vitals(ctx)).apmax }, apBefore, apAfter));
      }
      const r = await ctx.screen.read("roll-result");
      if (r) await refereeRoll(ctx, bot, r);
      await ctx.screen.tap("combat-continue");
      await wait(ctx, 600);
      continue;
    }
    if (await ctx.screen.has("additional-done")) { await ctx.screen.tap("additional-done"); await wait(ctx, 500); continue; }
    if (await ctx.screen.has("combat-finish")) {
      const end = await ctx.screen.read("combat-finish");
      ctx.log(bot, `the fight ends: ${end && end.kind}`);
      await ctx.verify(bot, "combat.loot", ref.loot(end));
      await ctx.screen.tap("combat-finish");
      await wait(ctx, 500);
      return;
    }

    // The board itself: attack a foe, or take a non-attack way out.
    const foes = await ctx.screen.all("foe");
    const live = foes.filter((f) => !f.disabled);

    // Are we actually winning? Count every foe on the board, tappable or not.
    if (foes.length < bestCount) { bestCount = foes.length; sinceProgress = 0; }
    else sinceProgress++;
    // Foes that bring friends (Feral Ghouls, First Generation Synths) keep the
    // count bobbing up and down, so "no progress" alone can miss a fight that
    // is never going to end — half the patience spent is reason enough to
    // start looking for the door.
    if (!bailing && turn >= Math.floor(maxTurns / 2)) { bailing = true; wayIndex = 0; sinceProgress = 0; }
    if (!bailing && sinceProgress >= 8) {
      bailing = true;
      wayIndex = bot.style === "fighter" ? 1 : 0;   // a fighter talks before it runs
      sinceProgress = 0;
    }
    if (bailing) {
      if (wayIndex >= ways.length) {
        // None of them got us out — swing again for a while, then try the whole
        // set afresh. A Retreat ends the fight win or lose, so repeating it is
        // the reliable way out of anything but a Dead End.
        bailing = false;
        wayIndex = 0;
        sinceProgress = 0;
      } else {
        const way = ways[wayIndex];
        if (await ctx.screen.has("combat-mode", { mode: way })) {
          await ctx.screen.tap("combat-mode", { where: { mode: way } });
          await wait(ctx, 250);
        }
        if (await ctx.screen.has("combat-go")) {
          ctx.log(bot, `the fight is not thinning out (${foes.length} foes) — trying ${way}`);
          await ctx.screen.tap("combat-go");
          await wait(ctx, 700);
          wayIndex++;          // if that did not end it, try the next way out
          continue;
        }
        wayIndex++;            // this way is not on offer at all
        continue;
      }
    }

    if (live.length) {

      // Threat sets the Oppose Difficulty (pg.98), so the weakest foe is the
      // easiest to Defeat and thinning the board is how a fight is won. That
      // is what most players do, so it is the default here; only the styles
      // that declare "highest-threat" go for the biggest thing in the room.
      const goesBig = bot.style === "fighter" || bot.style === "chaos";
      const order = goesBig
        ? [...live].sort((a, b) => Number(b.threat) - Number(a.threat))
        : [...live].sort((a, b) => Number(a.threat) - Number(b.threat));
      const target = order[0];
      // Tap by position, not by name: several foes of the same kind share a
      // name, and a name lookup takes the last of them — so the bot could
      // attack a different foe than the one it reasoned about.
      await ctx.screen.tap("foe", { index: target._i });
      ctx.log(bot, `attacks ${target.name} (Threat ${target.threat})`);
      await wait(ctx, 700);
      // That foe's Threat should be the Difficulty you just rolled against.
      await ctx.screen.waitFor("roll-result", null, 2000);
      const res = await ctx.screen.read("roll-result");
      if (res && String(res.action) === "Oppose") {
        const found = ref.oppose(target, res);
        if (found) await ctx.verify(bot, "combat.oppose", found);
        // …and a successful Oppose takes that foe off the board (pg.293).
        // Only a PASSED Oppose tests that rule, so only then does it count as
        // exercised: a check that short-circuits is not evidence of anything.
        if (await ctx.screen.has("combat-continue")) await ctx.screen.tap("combat-continue");
        await wait(ctx, 500);
        if (ref.num(res.passed === "true" ? 1 : 0)) {
          const after = await ctx.screen.all("foe");
          await ctx.verify(bot, "combat.threat", ref.opposeDefeats(target, res, foes, after));
        }
      }
      continue;
    }

    // No foe is tappable: either a non-attack mode is selected, or it is the
    // enemy's beat. Chaos bots sometimes switch mode; everyone else waits.
    if (await ctx.screen.has("combat-go")) {
      await ctx.screen.tap("combat-go");
      await wait(ctx, 700);
      continue;
    }
    await wait(ctx, 900);
  }
  const left = await ctx.screen.all("foe");
  await ctx.find(
    "stall",
    "The fight never ended",
    `after ${maxTurns} turns, with ${left.length} foe(s) still up — Flee and Talk Down did not get out either`,
    bot
  );
}

/** One beat of play: do what the Director says, then clear up after it. */
async function beat(ctx, bot) {
  const before = await watch(ctx, bot);
  // Remember the stage we are on, so the sequence can be checked for the
  // book's Travel -> Encounter -> Action -> Journaling order.
  if (before && before.stage) {
    bot._stages = bot._stages || [];
    if (bot._stages[bot._stages.length - 1] !== before.stage) bot._stages.push(before.stage);
  }

  if (await survive(ctx, bot)) return "survived";

  // Combat takes over the screen and drives itself.
  if (before && before.combat === "true") { await fight(ctx, bot); return "fight"; }

  const step = await ctx.screen.read("next-step");
  if (!step) {
    const note = await ctx.screen.read("next-step-note");
    if (note) { await wait(ctx, 800); return "waiting"; }
    // Say what WAS on screen: "stage null" on its own cannot be acted on.
    const seen = await ctx.screen.page.evaluate(() => ({
      path: location.pathname,
      dialog: (document.querySelector("[role=dialog] h3, [role=dialog] h2")?.textContent || "").trim(),
      vitals: !!document.querySelector("[data-bot=vitals]"),
      text: (document.body.innerText || "").replace(/\s+/g, " ").trim().slice(0, 140),
    })).catch(() => null);
    await ctx.find("stall", "The Director offered nothing to do",
      `stage ${before && before.stage}${seen ? ` — at ${seen.path}, vitals ${seen.vitals ? "present" : "MISSING"}${seen.dialog ? `, dialog "${seen.dialog}"` : ""}: ${seen.text}` : ""}`, bot);
    return "stall";
  }

  const kind = step.kind;
  // Before travelling, note what the map said you could reach from here.
  const offered = kind === "travel" ? await ctx.screen.all("square") : null;
  await ctx.need(bot, "next-step", null, `Do what the Director says (${kind}):`);
  ctx.log(bot, `Director: ${step.text}`);
  await wait(ctx, 500);

  // Level Up opens the Perk picker; the app can choose one for you.
  if (kind === "levelUp" && (await ctx.screen.has("levelup-auto"))) {
    // Every Perk the picker offers must meet the Requirement it states
    // (pg.150-157). The sheet's S.P.E.C.I.A.L. is read once and cached — the
    // picker covers the character sheet, so it cannot be fetched now.
    const offered = await ctx.screen.all("perk");
    if (offered.length && bot._special) {
      const bad = offered.flatMap((row) => ref.perkOffer(row, bot._special, before && before.level));
      await ctx.verify(bot, "growth.perk", bad);
    }
    await ctx.screen.tap("levelup-auto");
    await wait(ctx, 400);
  }
  // Each Action may be taken once per Round (pg.120): note what the Round has
  // already used, then check this one was not among them.
  if (kind === "openAction" && step.action) {
    // Two ways to be wrong: the app runs an Action it already recorded, or it
    // forgets to record one and offers it again. The first reads the app's own
    // list; the second needs the bots to keep their own count per Round.
    const round = String((before && before.round) || "?");
    if (bot._actionRound !== round) { bot._actionRound = round; bot._actionsSeen = []; }
    const repeated = bot._actionsSeen.includes(step.action)
      ? [{ type: "rules", message: `The Director offered "${step.action}" twice in Round ${round}; the book allows each Action once (already run: ${bot._actionsSeen.join(", ")})` }]
      : [];
    bot._actionsSeen.push(step.action);
    await ctx.verify(bot, "round.one-action",
      ref.oneAction(before && before.actions, step.action).concat(repeated));
  }
  // An Action that needs a Skill Test opens the resolver.
  await resolveTest(ctx, bot);
  await settleScreen(ctx, bot);

  // Clearing the Blocker is d20 + Level on the book's table (pg.151).
  if (kind === "clearBlocker") {
    await wait(ctx, 400);
    const res = await ctx.screen.read("blocker-result");
    if (res) {
      ctx.log(bot, `Clear Blocker: d20 ${res.die} + level = ${res.total} → ${res.name}`);
      await ctx.verify(bot, "quest.blocker", ref.clearBlocker(res, before && before.level));
    }
  }
  if (kind === "openAction" && before && before.irradiated === "true") {
    await ctx.verify(bot, "round.irradiated", ref.irradiatedAction(before, await vitals(ctx)));
  }
  if (kind === "travel") {
    const after = await vitals(ctx);
    await ctx.verify(bot, "round.travel-cost", ref.travel(before, after));
    await ctx.verify(bot, "round.travel-adjacent", ref.travelAdjacent(offered, after && after.sector));
  }
  if (kind === "fight") { await fight(ctx, bot); }
  const now = await vitals(ctx);
  if (now && now.stage && bot._stages && bot._stages[bot._stages.length - 1] !== now.stage) {
    bot._stages.push(now.stage);
    await ctx.verify(bot, "round.stages", ref.stageOrder(bot._stages.slice(-2)));
  }
  return kind;
}


/* ---------------------------------------------------------------- scenarios

   Two rules in the inventory describe branches a campaign reaches only by
   luck of the dice: `round.irradiated` needs a Safe Action taken on a square
   carrying the Irradiated Truth, and `quest.blocker` needs the Dweller to be
   standing on the Main Quest Blocker Location. Five straight campaigns played
   both branches zero times, so both rules reported "checked but not
   exercised" — a check that never runs is no better than a gap.

   So after organic play the bots seed the save and play the branch on
   purpose. Seeding runs LAST, in `finish`, so it cannot colour the coverage
   or the findings of the campaign proper, and each patch only writes state
   the game itself could have produced: Truths are rolled per square, the
   Dweller walks to the Blocker, and a Dweller at full HP with no Rads is just
   a rested one.

   The save is restored by navigating to the entry rather than reloading: the
   harness' static server answers a deep SPA path such as /round with a
   literal 404 and never serves the app's own 404.html fallback. */

const SAVE_KEY = "wasteland-wanderer-storage";

/* Mark every square Irradiated, so whichever square the Round ends on charges
   the Rad a Safe Action costs there (pg.136). */
function seedIrradiated(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return "no save";
  const o = JSON.parse(raw);
  const s = o && o.state;
  if (!s || !s.mainQuest) return "no character";
  const TRUTH = "Irradiated: The land glows faintly, twisted by years of radiation.";
  const sd = Object.assign({}, s.sectorData || {});
  for (let n = 1; n <= 25; n++) {
    const cur = sd[n] || { explored: false, scavengeAvailable: false };
    const truths = (cur.truths || []).slice();
    if (!truths.some((t) => String(t).indexOf("Irradiated") === 0)) truths.unshift(TRUTH);
    sd[n] = Object.assign({}, cur, { truths: truths });
  }
  s.sectorData = sd;
  // A rested Dweller, so the Rads the scenario is about do not kill it first.
  s.hp = s.maxHp;
  s.rads = 0;
  localStorage.setItem(key, JSON.stringify(o));
  return "";
}

/* Stand the Dweller on the Blocker Location, which is where the Director
   offers Clear Blocker (pg.151). A quest rolled as "Unknown Location" has no
   location at all; the book resolves that by replacing the Blocker with a
   fresh roll and then generating a Location (pg.149), so the seed does
   exactly that rather than inventing a state the game cannot hold. */
function seedAtBlocker(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return "no save";
  const o = JSON.parse(raw);
  const s = o && o.state;
  if (!s || !s.mainQuest) return "no character";
  const EDGE = [1, 2, 4, 5, 6, 10, 11, 15, 16, 20, 22, 23, 25];
  const q = Object.assign({}, s.mainQuest);
  if (!q.blockerLocation) {
    q.blockerLocation = EDGE[0];
    if (q.blocker === "Unknown Location") {
      q.blocker = "Guarded";
      q.blockerDesc = "Your goal is heavily guarded by a set of threats that will require eliminating, bypassing, or distracting.";
    }
  }
  if (q.status !== "Active") q.status = "Active";
  s.mainQuest = q;
  s.currentSector = q.blockerLocation;
  const sd = Object.assign({}, s.sectorData || {});
  sd[q.blockerLocation] = Object.assign(
    { explored: false, scavengeAvailable: false }, sd[q.blockerLocation] || {}, { explored: true });
  s.sectorData = sd;
  s.hp = s.maxHp;
  s.rads = 0;
  localStorage.setItem(key, JSON.stringify(o));
  return "";
}

/* Put the Dweller one hit from the floor, with no Supplies. Travelling without
   Supplies costs 2 HP (pg.136), so the next Travel drops it to 0 and the app
   must roll an Injury and offer the Miraculous Escape (pg.227) -- the same
   non-combat damage path whose missing Injury was a real bug this session.
   Whether the Dweller goes down at all is otherwise pure luck of the dice, so
   `health.injury` and `health.survive` sat unexercised on most seeds. */
function seedOnTheBrink(key) {
  const raw = localStorage.getItem(key);
  if (!raw) return "no save";
  const o = JSON.parse(raw);
  const s = o && o.state;
  if (!s || !s.mainQuest) return "no character";
  s.hp = 1;
  s.supplies = 0;
  localStorage.setItem(key, JSON.stringify(o));
  return "";
}

async function scenario(ctx, bot, label, patch, beats) {
  const why = await ctx.page.evaluate(patch, SAVE_KEY).catch((e) => String(e.message || e));
  if (why) { ctx.log(bot, `scenario "${label}" skipped: ${why}`); return false; }
  const origin = new URL(ctx.page.url()).origin;
  await ctx.page.goto(`${origin}/index.html`, { waitUntil: "domcontentloaded" }).catch(() => {});
  await wait(ctx, 900);
  await ctx.screen.closeDialogs(3).catch(() => {});
  await ctx.screen.tap("nav-round", { timeout: 1500 }).catch(() => {});
  await wait(ctx, 500);
  const v = await vitals(ctx);
  if (!v) { ctx.log(bot, `scenario "${label}" skipped: the save did not restore`); return false; }
  ctx.log(bot, `— scenario: ${label} — Round ${v.round}, Square ${v.sector} —`);
  for (let i = 0; i < beats; i++) {
    const ok = await ctx.act(bot, `${label} beat ${i + 1}`, () => beat(ctx, bot));
    if (!ok) break;
  }
  return true;
}

/* Play both seeded branches. Called from the adapter's `finish`. */
async function scenarios(ctx, bot) {
  await scenario(ctx, bot, "a Safe Action on an irradiated square", seedIrradiated, 6);
  await scenario(ctx, bot, "standing on the Main Quest Blocker", seedAtBlocker, 6);
  // Last, because it is meant to end badly.
  await scenario(ctx, bot, "one hit from the floor, out of Supplies", seedOnTheBrink, 8);
}

module.exports = { wait, vitals, beat, fight, resolveTest, settleScreen, survive, refereeRoll, scenarios };
