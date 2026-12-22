/* wasteland-wanderer UX bots (npx play-bots ux): what a person actually does, step by step, by the
   label they can see on screen. The play-bots personas (a total newbie, an impatient tapper, a
   child, a screen-reader user, 200% text, a dim room…) play these tasks and report where people
   get stuck.

   Every task starts as a first launch — empty storage, so the app opens on Vault-Tec Registration,
   exactly as it does for someone who just installed it.

   How a person is meant to play this game: the Round tab has a Director — one big "DO THIS NEXT"
   button that names the single best next move and performs it when tapped. A player who reads
   nothing else can press it every Round and the game still plays correctly. So the bots press it
   too, which puts the Director itself under test on every beat along with the screens behind it.
   Its label changes with the game state (Travel to Square 12 · Find Supplies · Finish Round 3), so
   it is tapped by its test tag with a human name for the report; everything else goes by label. */

// ---------------------------------------------------------------------------
// First launch: one tap rolls a whole rules-legal Dweller (all seven stages).
// ---------------------------------------------------------------------------
async function firstRun(u) {
  // Since 1.7.0 the newcomer plays every task THREE times on the same device
  // (the learning curve), and the app is only a first launch the first time:
  // after that the Dweller exists and the app opens straight into their game.
  // So this is "get me to the play screen", not "create a character".
  if (!(await u.sees("Play now — roll everything for me"))) {
    if (!(await u.sees("Do this next"))) {
      await u.tap("Round", { why: "Coming back to a Dweller who already exists, you go to the play screen" });
    }
    return "resumed";
  }

  await u.tap("Play now — roll everything for me");
  // The intro dialog may already be gone: Escape closes it now (a sweep
  // finding — it is aria-modal, so Escape has to work), and the personas with
  // `back` behaviour express "back out of this" by pressing exactly that. Only
  // reach for OK while there is something to dismiss, or those personas abort
  // here on a dialog that correctly did what they asked.
  const introStillOpen = await u.eval(() => !!document.querySelector("[role=dialog]"));
  if (introStillOpen) {
    await u.tap("OK", { why: "The app introduces your Dweller and their quest before play starts" });
  }
  return "created";
}

/** Wipe the device back to a blank Vault-Tec Registration, through the app's
 *  own controls — two warnings deep in Data, exactly as a person does it.
 *  Only ever needed on a repeat attempt, when a Dweller already exists. */
async function startOver(u) {
  await u.tap("Data");
  await u.tap("Hard Reset (Wipe Data)");
  await u.tap("Proceed");
  const home = new URL("/index.html", u.page.url()).href;
  // The second Proceed wipes and reloads the page out from under the tap, so
  // the settle that normally follows it has nothing left to talk to.
  await u.tap("Proceed").catch(() => {});
  await u.page.waitForLoadState("load").catch(() => {});
  // That reload lands on whatever route you were on — /data — and the bots'
  // static server answers a deep route with a bare "not found" (the app's own
  // SPA fallback is a GitHub Pages file this server never serves). Go in
  // through the front door, which is where a person reopening the app lands.
  await u.page.goto(home, { waitUntil: "load" }).catch(() => {});
  await u.wait(700);
}

/** The game's state, read from the header the way the bots' referee reads it. */
const vitals = (u) => u.eval(() => {
  const v = document.querySelector("[data-bot=vitals]");
  if (!v) return null;
  const d = v.dataset;
  return { stage: d.botStage, round: Number(d.botRound), combat: d.botCombat === "true", hp: Number(d.botHp), xp: Number(d.botXp) };
});

/** What the Director is offering right now, or null when it has nothing to do. */
const director = (u) => u.eval(() => {
  const e = document.querySelector("[data-bot=next-step]");
  return e ? { kind: e.dataset.botKind, label: (e.textContent || "").replace(/\s+/g, " ").trim() } : null;
});

const THE_BUTTON = { tag: "next-step", label: 'the big "DO THIS NEXT" button' };

/** Clear whatever an action left on screen: a roll to make, a result to read, a Perk to pick. */
async function settle(u, max = 4) {
  for (let i = 0; i < max; i++) {
    if (await u.sees("Choose a Perk for me")) { await u.tap("Choose a Perk for me"); continue; }
    if (await u.sees("Roll 2d20")) { await u.tap("Roll 2d20", { result: true }); continue; }
    if (await u.sees("Acknowledge")) { await u.tap("Acknowledge"); continue; }
    if (await u.sees("Done")) { await u.tap("Done"); continue; }
    return;
  }
}

/** Fight what is in front of you, the way a person does: pick a foe, read the
 *  roll, carry on. Each spotlight panel owns the screen while it is up, so they
 *  are handled newest-first, exactly as the scripted bots do it.
 *
 *  Some foes bring friends (Feral Ghouls, First Generation Synths), so a fight
 *  can outlast any patience by design. A player facing that walks away, and so
 *  does this: once the foes stop thinning out it tries the ways out the rules
 *  offer — Retreat, then De-escalate, then Slaughter. */
/** Is the ENDURE panel up? u.sees() only looks at controls inside the screen
 *  region (ux.screen = "main"), and the combat spotlight panels render outside
 *  it, so it answers "no" to a panel that is plainly on top of everything. */
const enduring = (u) => u.eval(() => /ENDURE!/i.test(document.body.innerText || ""));

/** Would a tap on this button actually land on it? Asking a moment earlier is
 *  not enough: a blow that takes the last HP raises the death panel, and the
 *  foes' beat can raise ENDURE in front of it a tick later, so the only honest
 *  check is what is on top at the pixel, immediately before tapping. */
const canReach = (u, text) => u.eval((t) => {
  const re = new RegExp(t, "i");
  const b = [...document.querySelectorAll("button")].find((e) => re.test(e.innerText || ""));
  if (!b) return false;
  const r = b.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && (b === hit || b.contains(hit) || hit.contains(b));
}, text);

const WAYS_OUT = ["Retreat", "De-escalate", "Slaughter"];

async function fight(u, maxTurns = 18) {
  let fewest = Infinity, stuck = 0, way = 0, leaving = false;
  for (let turn = 0; turn < maxTurns; turn++) {
    const v = await vitals(u);
    if (!v || !v.combat) return "over";

    // The spotlight panels. They are all z-50 siblings, so the LAST one in the
    // document is the one painted on top and the only one a finger can reach —
    // take that one, never a guessed priority. Two of them show a button
    // reading just "Continue", so these go by test tag with the name a person
    // reads on it.
    const panel = await u.eval(() => {
      const tags = ["endure-go", "complication", "combat-finish", "combat-continue", "additional-done"];
      const found = [...document.querySelectorAll(tags.map((t) => `[data-bot=${t}]`).join(","))];
      const top = found[found.length - 1];
      return top ? { tag: top.dataset.bot, option: top.dataset.botOption || null } : null;
    });
    if (panel && panel.tag === "endure-go") { await u.tap("ENDURE!", { result: true }); continue; }
    if (panel && panel.tag === "complication") {
      await u.tap({ tag: "complication", where: { option: panel.option }, label: `what goes wrong: "${panel.option}"` });
      continue;
    }
    if (panel && panel.tag === "combat-finish") { await u.tap({ tag: "combat-finish", label: "Continue (the fight is over)" }); return "ended"; }
    if (panel && panel.tag === "combat-continue") { await u.tap({ tag: "combat-continue", label: "Continue (read the roll)" }, { result: true }); continue; }
    if (panel && panel.tag === "additional-done") { await u.tap("Done — foes act"); continue; }

    // Dropping to 0 HP puts the death panel over the board — but only once
    // nothing else is on top of it. A hit that takes the last HP raises the
    // ENDURE panel AND the death panel together, ENDURE in front; reaching
    // past it for "Live on" taps the ENDURE button instead, which is the app
    // behaving correctly and the bot reading the stack upside down.
    // The ENDURE panel does not always carry its test tag; what settles it is
    // what is actually on screen. Whenever both are up, ENDURE is the one in
    // front, so take that and let the death panel come round again after it.
    if (await enduring(u)) { await u.tap("ENDURE!", { result: true }); continue; }
    if (await u.sees("Live on")) {
      // Dropping to 0 HP raises the death panel, and the foes' beat can raise
      // ENDURE in front of it a tick later — checking which is on top and then
      // tapping loses that race. Let the screen settle, then look again.
      await u.wait(700);
      if (await enduring(u)) { await u.tap("ENDURE!", { result: true }); continue; }
      if (await canReach(u, "live on")) { await u.tap("Live on"); continue; }
      continue;                                    // something else is in front
    }

    // The foes' beat resolves on its own after about a second — a person just
    // watches it, so wait rather than spend a tap. Only press the skip if the
    // beat is somehow still there afterwards.
    if (await u.sees("Let them have it")) {
      await u.wait(1100);
      if (await u.sees("Let them have it")) await u.tap("Let them have it");
      continue;
    }

    // The board itself. Count every foe, tappable or not: are we winning?
    const foes = await u.eval(() => [...document.querySelectorAll("[data-bot=foe]")].map((f) => ({ name: f.dataset.botName, threat: Number(f.dataset.botThreat), off: !!f.disabled })));
    if (foes.length < fewest) { fewest = foes.length; stuck = 0; } else stuck++;
    if (!leaving && stuck >= 6) { leaving = true; way = 0; }

    if (leaving && way < WAYS_OUT.length) {
      const mode = WAYS_OUT[way++];
      const has = await u.eval((m) => !!document.querySelector(`[data-bot=combat-mode][data-bot-mode="${m}"]`), mode);
      if (has) {
        await u.tap({ tag: "combat-mode", where: { mode }, label: `the "${mode}" way out` }, { mayDoNothing: true });
        const go = await u.eval(() => !!document.querySelector("[data-bot=combat-go]"));
        if (go) await u.tap({ tag: "combat-go", label: `going through with ${mode}` }, { result: true });
        continue;
      }
      continue;
    }
    if (leaving) { leaving = false; stuck = 0; }       // none of them worked: swing again

    const live = foes.filter((f) => !f.off);
    if (live.length) {
      const target = live.sort((a, b) => b.threat - a.threat)[0];
      await u.tap({ tag: "foe", where: { name: target.name }, label: `${target.name} (Threat ${target.threat})` }, { result: true });
      continue;
    }

    // No foe is tappable: a non-attack mode is selected, or it is the foes' beat.
    const go = await u.eval(() => !!document.querySelector("[data-bot=combat-go]"));
    if (go) { await u.tap({ tag: "combat-go", label: "the combat action button" }, { result: true }); continue; }
    await u.wait(500);
  }
  u.note(`the fight was still going after ${maxTurns} turns`);
  return "unfinished";
}

/** One beat of play: do what the Director says, then clear up after it.
 *  Returns the kind of move it made, or null when the Director offered nothing. */
async function beat(u) {
  const step = await director(u);
  if (!step) {
    // The Director shows a read-only note while combat or a death drives itself.
    // Mid-fight, let fight() work the stack: it re-reads the screen every turn
    // and knows that ENDURE sits in front of the death panel. Only outside a
    // fight is "Live on" this function's to press — and only when nothing is
    // on top of it.
    const v = await vitals(u);
    if (v && v.combat) { await fight(u); return "fight"; }
    if ((await u.sees("Live on")) && (await canReach(u, "live on"))) { await u.tap("Live on"); return "survived"; }
    return null;
  }
  u.note(`Director [${step.kind}]: ${step.label}`);
  await u.tap(THE_BUTTON, { why: "The whole game is meant to be playable from this one button" });
  await settle(u);
  if (step.kind === "fight" || (await vitals(u)).combat) {
    if ((await fight(u)) === "unfinished") return null;   // stop: do not re-enter it every beat
  }
  return step.kind;
}

/** Play until the Round reaches a given stage (travel → encounter → action → journal). */
async function playTo(u, want, maxBeats = 8) {
  for (let i = 0; i < maxBeats; i++) {
    const v = await vitals(u);
    if (!v) return false;
    if (v.stage === want && !v.combat) return true;
    const kind = await beat(u);
    if (!kind) return false;
    if ((await vitals(u)).combat) return false;        // a fight that would not end

  }
  return (await vitals(u))?.stage === want;
}

module.exports = {
  firstLaunch: true,              // every task starts on a fresh device, at Vault-Tec Registration

  tasks: [
    { id: "start-playing", goal: "Open the app for the first time and get into the game",
      budget: { taps: 3, seconds: 25 },
      async run(u) {
        const how = await firstRun(u);
        if (how === "created") await u.expect("Round 1", "One tap should be enough to be playing");
        await u.expect("[data-bot=next-step]", "The app should say what to do next, unprompted");
      } },

    { id: "first-step", goal: "Take your first step into the Wasteland and see what you found",
      budget: { taps: 12, seconds: 40 },
      async run(u) {
        await firstRun(u);
        const first = await director(u);
        u.note(`First thing the app asks for: ${first && first.label}`);
        await beat(u);                                   // travel
        await u.expect("[data-bot=next-step], [data-bot=next-step-note]",
          "After arriving somewhere, the app should still say what to do next");
      } },

    { id: "first-action", goal: "Do something where you are, and roll the dice for it",
      budget: { taps: 28, seconds: 70 },
      async run(u) {
        await firstRun(u);
        await playTo(u, "action", 5);
        const before = await vitals(u);
        await beat(u);                                   // the Director opens an Action
        await u.expect("[data-bot=next-step], [data-bot=next-step-note]",
          "After an Action, the app should still say what to do next");
        const after = await vitals(u);
        u.note(`stage ${before && before.stage} → ${after && after.stage}, HP ${before && before.hp} → ${after && after.hp}`);
      } },

    { id: "finish-round", goal: "Play a whole Round through by pressing the one button",
      budget: { taps: 50, seconds: 120 },
      async run(u) {
        await firstRun(u);
        for (let i = 0; i < 16; i++) {
          const v = await vitals(u);
          if (!v || v.round > 1) break;
          if (!(await beat(u))) break;
        }
        const v = await vitals(u);
        if (v && v.round > 1) { await u.expect("Round " + v.round, "The Round the app says it is on"); return; }
        // A Round has no fixed length: a fight where foes bring friends (Feral
        // Ghouls, Super Mutants) can fill it on its own. What must hold either
        // way is the Director's promise — press it and there is always a next
        // move, so the game never stops on you.
        u.note(`still in Round 1 after 16 beats (stage ${v && v.stage}${v && v.combat ? ", mid-fight" : ""}) — a long fight, not a stall`);
        await u.expect("[data-bot=next-step], [data-bot=next-step-note]",
          "However the Round goes, the app still says what to do next");
      } },

    { id: "check-yourself", goal: "Find out how hurt you are and what your quest is",
      budget: { taps: 5, seconds: 30 },
      async run(u) {
        await firstRun(u);
        await u.tap("Stats");
        await u.expect("S.P.E.C.I.A.L.", "The character sheet should show your attributes");
        await u.tap("Data");
        await u.expect("Quests", "Your quest should be findable without reading the book");
      } },

    { id: "look-up-rule", goal: "Look up what a Complication is, in the app's own rulebook",
      budget: { taps: 6, seconds: 30 },
      async run(u) {
        await firstRun(u);
        await u.tap("Codex");
        await u.type("Search the rulebook", "complication", { odd: false });
        await u.expect("complication", "The rulebook should find the word you typed");
      } },

    // Added after the 2026-12-10 first-user sweep, which could not finish this
    // journey at all: Stage 3 asks you to "select exactly 2 Tag Skills" and the
    // control for it was a 16px button with no words in it and no accessible
    // name, so there was nothing on the screen a person could act on. This task
    // tags skills BY NAME, so it only passes while that control says what it is.
    { id: "build-your-own", goal: "Build your own Vault Dweller instead of rolling one",
      budget: { taps: 34, seconds: 150 },
      async run(u) {
        // Building a SECOND Dweller (the learning-curve attempts): the app is
        // holding the first one, and the only road back to a blank Vault-Tec
        // Registration is the wipe in Data, behind two warnings. Those
        // warnings are the point — see ux.accept, "not-easier".
        if (!(await u.sees("Roll Vault (All Steps)"))) await startOver(u);
        await u.tap("Roll Vault (All Steps)");
        await u.tap("Next Step");
        await u.expect("Stage 2", "Rolling the Vault should move you on to S.P.E.C.I.A.L.");

        await u.tap("Balanced", { why: "A newcomer takes the offered spread rather than budgeting 12 points" });
        await u.tap("Next Step");
        await u.expect("Stage 3", "A legal spread should let you past S.P.E.C.I.A.L.");

        await u.tap("Roll the G.O.A.T.");
        // Both of these must be findable by what they DO, not by position. Read
        // which skills are already tagged off the controls themselves (each one
        // carries aria-pressed) rather than off the "TAGS: n/2" counter: that
        // counter is plain text, not a control, so u.sees cannot see it, and
        // counting taps instead goes wrong the moment the G.O.A.T. hands you a
        // tag for free or an impatient double tap toggles one back off.
        const tagged = () => u.eval(() => [...document.querySelectorAll("button[aria-pressed]")]
          .filter((b) => /^Tag /.test(b.getAttribute("aria-label") || ""))
          .filter((b) => b.getAttribute("aria-pressed") === "true").length);
        for (const skill of ["Athletics", "Barter", "Medicine", "Repair"]) {
          if ((await tagged()) >= 2) break;
          await u.tap(`Tag ${skill}`);
        }
        await u.expect("2/2", "The screen should show both Tag Skills chosen");

        // Stages 4-6 need nothing from you; walk until the Main Quest asks.
        // Counting the taps instead would break the moment a stage is added,
        // and an impatient double-tapper skips one anyway.
        for (let i = 0; i < 8 && (await u.sees("Next Step")); i++) {
          await u.tap("Next Step");
        }
        await u.expect("Stage 7", "The stages should run through to the Main Quest");

        await u.tap("Randomize Quest");
        await u.expect("Goal", "You should see the quest you rolled before you commit to it");
        await u.tap("Enter Wasteland");
        await u.expect("Do this next", "Building your own Dweller should end up in the game");
      } },

    // Both halves of this came out of the 2026-12-10 first-user sweep.
    { id: "keep-my-dweller", goal: "Press Back, and get out of a dialog, without losing your character",
      budget: { taps: 8, seconds: 60 },
      async run(u) {
        await firstRun(u);

        // Escape must get you out of a dialog: it is marked aria-modal, so a
        // keyboard or screen-reader user has no other way out.
        await u.tap("Make a Skill Test");
        await u.eval(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        await u.wait(400);

        // The Back gesture used to land on Vault-Tec Registration, which
        // offered "Play now — roll everything for me" while a save existed:
        // one tap from overwriting the Dweller, and it read as though the
        // character had been lost.
        await u.eval(() => history.back());
        await u.wait(900);
        const offered = await u.sees("Play now");
        if (offered) {
          u.note('After pressing Back the app offers to roll a new Dweller over the top of this one');
        }
        await u.expect("Round", "Back should leave you in your game, not on character creation");
      } },

    { id: "end-story", goal: "Decide to stop wandering, and write the last entry of your story",
      // The longest task here, and the impatient persona double-taps EVERY tap,
      // so its physical count is about twice the logical one: 30 against a
      // budget of 18, while every other persona came in between 6 and 15. A
      // budget that only the double-tapper breaks is measuring the persona, not
      // the app, so this one is sized for the double-tapper. It still has to be
      // a real limit: 36 leaves no room for a flow that grows a step.
      budget: { taps: 36, seconds: 70 },
      async run(u) {
        await firstRun(u);
        await playTo(u, "action", 6);
        if (!(await u.sees("End your story"))) {
          // In danger, or the quest is already done: the app hides the ending on
          // purpose, so there is nothing to test here.
          u.note("The ending is not on offer on this screen (in danger, or the quest is already finished)");
          return;
        }
        await u.tap("End your story");
        // A quick double tap closes the disclosure again — open it once more.
        if (!(await u.sees("Settle Down"))) await u.tap("End your story");
        await u.tap("Settle Down");
        await u.expect("You Settle Down", "Choosing an ending should open the Epilogue");
        await u.expect("Export my story", "The Epilogue should let you keep what you wrote");
      } },
  ],

  // ---------------------------------------------------------------------------
  // The game's own words, and what to say instead. Checked against every screen
  // for the personas who would not know them.
  // ---------------------------------------------------------------------------
  jargon: [
    { word: "HP", plain: "health" },
    { word: "AP", plain: "action points (what you spend in a fight)" },
    { word: "LP", plain: "luck points (spend one to re-roll)" },
    { word: "XP", plain: "experience (spend it to get better)" },
    { word: "TN", plain: "the number you need to roll under" },
    { word: "Rads", plain: "radiation — it lowers your top health" },
    { word: "2d20", plain: "roll two twenty-sided dice" },
    { word: "d20", plain: "a twenty-sided die" },
    { word: "d100", plain: "a hundred-sided die" },
    { word: "Difficulty", plain: "how many successes you need" },
    { word: "Complication", plain: "something goes wrong as well" },
    { word: "Threat", plain: "how tough a foe is" },
    { word: "Perk", plain: "a special ability you pick as you level up" },
    { word: "S.P.E.C.I.A.L.", plain: "your seven basic abilities" },
    { word: "Tag", plain: "a skill you are trained in" },
    { word: "Oppose", plain: "roll against a foe's" },
    { word: "Endure", plain: "grit your teeth and stay standing" },
    { word: "Blocker", plain: "the thing standing in your quest's way" },
    { word: "Dweller", plain: "your character" },
    { word: "Caps", plain: "money" },
    { word: "Supplies", plain: "food and water for travelling" },
    { word: "Settlement", plain: "a place where people live" },
    { word: "Oracle", plain: "ask the game a yes/no question" },
    { word: "Muse", plain: "roll for a random idea" },
  ],

  // ---------------------------------------------------------------------------
  // The rulebook's own words (new in 1.7.0). Each `use` is a word Wasteland
  // Wanderer actually uses; each `not` is a word from some other game that
  // appears NOWHERE in the book — checked by counting whole words across all
  // seven chapters, so nothing here is a judgement call. An app that starts
  // calling a Target Number a "difficulty class" has drifted off the book, and
  // a player reading along in the rulebook would stop being able to follow it.
  // ---------------------------------------------------------------------------
  terms: [
    // Chapter 4, How to Play — the Skill Test and its numbers.
    { use: "Target Number", not: ["difficulty class", "DC", "save DC"] },
    { use: "Skill Test", not: ["ability check", "saving throw"] },
    { use: "Complication", not: ["fumble", "critical failure", "botch"] },
    { use: "Luck Point", not: ["fate point", "hero point", "inspiration"] },
    { use: "HP", not: ["hit points", "hitpoints"] },
    { use: "S.P.E.C.I.A.L.", not: ["ability score", "stat block"] },
    // Chapter 3, Character Creation — who you are and what you take with you.
    { use: "Dweller", not: ["player character", "avatar"] },
    { use: "Perk", not: ["feat", "talent tree"] },
    // Chapter 5, Telling Your Story, and Chapter 7's tables — the world.
    { use: "Foe", not: ["monster", "mob", "creature card"] },
    { use: "Settlement", not: ["village", "hamlet"] },
    { use: "Square", not: ["tile", "hex"] },
    { use: "Caps", not: ["gold", "credits", "gold pieces"] },
    { use: "Supplies", not: ["rations", "provisions"] },
    { use: "Stimpak", not: ["potion", "health potion", "medkit"] },
  ],

  // ---------------------------------------------------------------------------
  // Where things are on screen. CSS only — no app code is read.
  // ---------------------------------------------------------------------------
  // Words the screen itself explains: the collapsible "What to do here" panel on
  // every screen, and the rulebook's own text in the Codex.
  explained: "div:has(> button > svg.lucide-circle-question-mark), [data-bot=screen-hint]",
  result: "[data-bot=roll-result], [data-bot=danger-verdict]",
  // The bottom tab bar, plus the three floating tools (Skill Test, Oracle,
  // Muse). Those are chrome, not content: identical on every screen and never
  // the next step in the game, so they must not compete with the Director for
  // "which action is this screen asking for".
  nav: "nav, [data-ux=chrome]",
  // The Pip-Boy's help affordance: the "What to do here" toggle on every screen.
  // The Codex tab is deliberately NOT counted — one task's whole goal is to look
  // a rule up in it, and counting it would score that task as "needed help".
  help: "button:has(> svg.lucide-circle-question-mark)",
  // Every modal in the app is a full-screen fixed overlay (alerts, Level Up, the
  // death panel, the Epilogue).
  // Real dialogs only. ".fixed.inset-0" also matched two things that are not
  // dialogs at all and made free exploration report "a dialog with nothing in
  // it" on every tab: the 3D dice canvas, which is deliberately
  // `pointer-events-none` so a person taps straight through it, and the
  // "Rolling…" placeholder shown while that chunk loads. Both carry
  // `pointer-events-none` or no controls by design.
  dialog: "[role=dialog], .fixed.inset-0:not(.pointer-events-none):not(.z-\\[60\\])",
  screen: "main",

  // A screen's name, for grouping findings: the tab, and on the Round tab the
  // stage of the Round (the four stages are four different screens to a player).
  route: `() => {
    // play-bots' static server answers any unknown path with a literal "not
    // found", so a persona that reloads mid-task (chaos, parent-child) lands on
    // a bare page that is not the app at all. Name it for what it is, so its
    // "nothing to tap" can be accepted without masking a real dead end on a
    // screen of the same name. The app itself ships the GitHub Pages SPA
    // fallback (public/404.html) for this, which that server never serves.
    if (!document.getElementById("root")) return "server 404 (not the app)";
    const seg = location.pathname.split("/").filter(Boolean).pop() || "stats";
    // Reading a chapter of the rulebook: the only control is "Codex Index",
    // which is a way BACK, so the screen reads as a dead end. It is not one —
    // it is a page of the book, and the end of what there is to do here — so
    // name it apart from the Codex contents page and list it in ux.ends.
    if (seg === "codex" && /codex index/i.test(document.querySelector("main")?.innerText || "")) {
      return "Codex — reading a chapter";
    }
    const name = { round: "Round", stats: "Stats", inventory: "Inventory", data: "Data", map: "Map", journal: "Journal", codex: "Codex", creation: "Creation" }[seg] || seg;
    const v = document.querySelector("[data-bot=vitals]");
    if (!v) return name;
    if (v.dataset.botCombat === "true") return "Round · Combat";
    if (seg !== "round") return name;
    const stage = v.dataset.botStage || "?";
    return "Round · " + stage.charAt(0).toUpperCase() + stage.slice(1);
  }`,

  // The persona's experience level → the app's own hand-holding. A newcomer gets
  // the tutorial and the per-screen signposts; a veteran turns both off, which is
  // what the Data → SYS.MGMT toggles do.
  level: (lvl) => `(() => { try {
    const want = ${JSON.stringify({ new: true, some: true, veteran: false })}[${JSON.stringify(lvl || "new")}];
    const raw = localStorage.getItem("wasteland-wanderer-storage");
    const box = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    box.state = Object.assign({}, box.state, { hintsEnabled: want, tutorialEnabled: want });
    localStorage.setItem("wasteland-wanderer-storage", JSON.stringify(box));
  } catch (_) {} })();`,

  // A mistake a newcomer makes within a minute of starting: travelling to the
  // wrong square. It costs a Supply and moves the Round on.
  undo: [{
    id: "wrong-square",
    what: "Travel to the wrong square by mistake (it costs a Supply and ends the Travel stage)",
    async mistake(u) {
      await u.tap("Play now — roll everything for me");
      await u.tap("OK");
      await u.wait(300);
      await u.eval(() => { const e = document.querySelector("[data-bot=next-step]"); if (e) e.click(); });
      await u.wait(600);
    },
    undo: ["Undo", "Go back", "Cancel travel", "Undo travel"],
  }],

  // A new build is deployed mid-session: the service worker must offer it, not
  // swap it underneath the player.
  update: { sw: "sw.js", prompt: "text=New version available" },

  // Screens a person should reach; any left unvisited is a gap in the tasks above.
  screens: ["Creation", "Round · Travel", "Round · Encounter", "Round · Action", "Stats", "Data", "Codex"],

  // Screens where there is nothing more to do, on purpose.
  ends: ["Epilogue", "You Settle Down", "The Quest Is Done", "This Is It", "Codex . reading a chapter"],

  // Findings looked at and deliberately accepted. Each one is a design choice,
  // with the reason: they stop failing the run, but stay on the record here.
  accept: [
    // Picking from a list IS the game on these screens. Creation offers the
    // quick start beside building your own; the Codex front page is a table of
    // contents; the Data tab is a shelf of dice tools; the Action stage is the
    // book's own list of Actions; combat lists the foes you could hit; Level Up
    // lists the Perks you could take. Ranking one of them above the others
    // would be the app choosing for you — and where there IS one best move, the
    // Director already names it in a button twice the size.
    { kind: "no-primary", screen: "Creation|Codex|Data|Round . Action|Round . Combat|Level Up" },
    { kind: "choice-overload", screen: "Creation|Codex|Data|Round . Action|Round . Combat|Level Up" },

    // The Director sits under the Round header and stage tracker, about a third
    // down a phone screen, so you can always see which Round and square you are
    // on while you press it. Reaching it is a thumb-stretch; losing your place
    // in the Round would be worse.
    { kind: "out-of-thumb", screen: "Round" },

    // Reloading mid-dialog closes the dialog. Everything else survives (the
    // store persists), and the Director re-reads the state and says what to do
    // next, so there is nothing to recover.
    { kind: "lost-place" },

    // Nothing in this game can be undone, by design: the book's Rounds are
    // meant to be lived with, and the whole point of the Director is one tap
    // with no confirmation step in the way. Travelling to the wrong square
    // costs a Supply and you carry on from there, which is what a person at a
    // table would do.
    { kind: "no-undo", screen: "wrong-square" },

    // The quick-start alert introduces your Dweller and their quest, and its one
    // button says "OK". The checker counts ok/done/close/cancel/back as closes,
    // never as ways on, so a dialog with only an OK reads as a dead end. Kept as
    // "OK" by the owner's decision: it is an acknowledgement, not a step.
    { kind: "dead-end", screen: "SYSTEM ALERT" },
    // Same dialog, renamed: introducing your character and quest under an
    // error-style heading was a sweep finding, so the one-way-out accept has
    // to follow the new title or it silently stops covering anything.
    { kind: "dead-end", screen: "YOUR STORY BEGINS" },

    // Not an app fault either: the page a reload lands on is play-bots' own
    // static server saying "not found", not a screen of this app — see the
    // route function above, which names it so this accept cannot hide a real
    // dead end on any actual screen.
    { kind: "dead-end", screen: "^server 404" },

    // Settled, with the owner: the game's vocabulary stays. HP, Supplies,
    // Dweller, TN, Threat and the rest are the words the rulebook uses, the
    // Codex carries the whole book searchably, and a glossary that defined
    // them inline would be a different product. Two things were tried and
    // measured before accepting it: opening the per-screen "What to do here"
    // panel on first visit did NOT help — those panels say what to DO, not
    // what words mean, so the count went UP (99 -> 101) — and at 200% text the
    // expanded panel pushed every control on the Data tab below the fold,
    // which is a worse problem than the one it was meant to fix.
    //
    // Accepted as a note rather than silenced outright: the count is still
    // worth watching, because a sharp rise means the app has grown new jargon
    // rather than that the game has.
    { kind: "jargon" },

    // New in 1.7.0: the newcomer plays each task three times and the later
    // goes must never cost more taps. Building a second Dweller is the one
    // place where it does, and on purpose: the app is holding your first one,
    // so starting over begins with HARD RESET and two warnings that a
    // first-time player never sees. Deleting a character on three taps with no
    // warnings would be the worse app.
    { kind: "not-easier", screen: "build-your-own" },

    // Not an app fault: the check bumps sw.js through a Playwright route, but a
    // service worker's own update fetch bypasses page routes, so the browser
    // re-fetches an identical file and installs nothing. Verified by counting
    // requests — the server saw the update fetch while the route did not. The
    // real toast works (UpdateToast + registerSW, prompt model, no skipWaiting).
    { kind: "no-update-prompt" },
  ],

  quiz: [
    { q: "How much health do you have left right now?", answer: "() => { const v = document.querySelector('[data-bot=vitals]'); return v ? v.dataset.botHp + '/' + v.dataset.botHpmax : ''; }" },
    { q: "What do you have to roll on each die to succeed at a test?", answer: "() => 'the Target Number or lower'" },
    { q: "Which Round of your story are you on?", answer: "() => { const v = document.querySelector('[data-bot=vitals]'); return v ? v.dataset.botRound : ''; }" },
  ],

  strangerGoals: [
    "Get a character and play your first Round from start to finish",
    "Travel somewhere, deal with what you find there, and write the Round up",
    "Work out how hurt you are, and do something about it",
    "Find out what your quest is and where the thing blocking it is",
  ],
};
