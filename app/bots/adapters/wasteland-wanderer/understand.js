/* wasteland-wanderer understanding checks (npx play-bots understand).
 *
 * The other checks prove the app works. This one asks what somebody who has
 * never played makes of it: on this screen, what do I do, which button, what
 * will happen, what must I not do, where am I, am I finished here?
 *
 * Every screen the UI block photographs is here, with the `truth` of it — what
 * a player SHOULD come away understanding — plus the moments a real game puts
 * in front of you that no tab does: each kind of roll result, something going
 * wrong, the end of a Round, coming back the next day, dying, and the ending.
 */
const ui = require("./ui");
const { helpers } = require("./rulebook");
const { tapByName, toResolver, rollWith, clearTheWay } = helpers;

const D20 = 20;

/** What a player should take away from each screen the UI block already opens.
 *  Keyed by that block's names so the two can never drift apart. */
const TRUTH = {
  "First run":
    "You have no character yet, and nothing here can be got wrong. The one orange button — " +
    "\"Play now — roll everything for me\" — makes a complete, rules-legal Vault Dweller in a " +
    "single tap and drops you straight into Round 1; you can change any of it afterwards. " +
    "Below it is the long way: seven stages you fill in yourself. There is nothing to type.",

  "Round — the play screen":
    "This is where the game is actually played, and the only thing you have to press is the big " +
    "button under \"DO THIS NEXT\". It names the single best next move and performs it. A Round " +
    "runs Travel → Encounter → Action → Journal, shown in the strip at the top; press the button " +
    "each time and the game plays itself correctly. Everything else on this screen is optional.",

  "Character sheet":
    "Who your Dweller is: health, action points, luck, radiation, the seven S.P.E.C.I.A.L. " +
    "attributes and your skills. You come here to look. The - and + steppers are there to correct " +
    "a number by hand when something happens away from the app; nothing here moves the game on.",

  "Gear":
    "Everything you are carrying, your caps and supplies, and what it all weighs. You can equip or " +
    "sell things from here. Nothing on this screen moves the game on.",

  "Data and settings":
    "Your quest and the people you have met, the dice tools that roll on the book's tables, and " +
    "your save. Every generator writes what it rolls into your Journal. This is also where you " +
    "export or import a save, and where HARD RESET wipes the character — behind two warnings.",

  "Map":
    "The 25 squares of your region. The middle square is your Vault, the amber dot is where the " +
    "thing blocking your quest is, and X means impassable rubble. Tap a square to read it; tap " +
    "TRAVEL to go there, which costs 1 Supply. You do not have to come here — the Round screen " +
    "offers the travel you need.",

  "Journal":
    "The story you have written so far, newest first, and the official Vault-Tec record of your " +
    "Dweller. It is a record to read, not a screen to act on.",

  "Codex — the rulebook":
    "The whole rulebook, searchable. Type in the box to find a rule, or tap a chapter to read it, " +
    "then \"Codex Index\" to come back. Nothing here changes your game. If you are stuck, " +
    "\"START HERE: HOW TO PLAY\" is the two-minute version.",

  "Skill Test panel":
    "Roll a test for something you decided to do that the game has not offered. Pick an attribute " +
    "and a skill: their sum is your Target Number. Each die that lands at or under it is a Success. " +
    "Set Difficulty to how many Successes the task needs, then press Initiate to roll. Cancel " +
    "leaves without rolling and costs nothing.",

  "A roll — before the result":
    "The app has set your test up: the Target Number, the Critical range and how many Successes it " +
    "wants. Press \"Roll 2d20\" to roll. You can tick Try Your Luck first to spend a Luck Point for " +
    "a better chance, or Cancel to back out without rolling.",

  "A roll — after the result":
    "The dice have been read for you: how many Successes you scored, whether that beat the " +
    "Difficulty, and anything that went wrong as well. There is nothing to work out — read it and " +
    "press Acknowledge to carry on.",

  "A fight":
    "A fight. Tap a foe to strike it. The row of buttons above chooses HOW you are fighting — " +
    "Attack, Slaughter, Outwit, Talk Down or Flee — and Flee is how you leave a fight you cannot " +
    "win. The Combat Log keeps what has happened. The fight runs until one side stops.",
};

/** Reach a resolver and roll known dice, so a named kind of result is on screen. */
const resultFrom = (pick) => async (u) => {
  await u.tap("nav-round");
  await u.wait(400);
  const before = await toResolver(u);
  await rollWith(u, pick(before));
  await u.wait(500);
};

module.exports = {
  mode: "solo",

  // All a beginner is told before they look. What a friend would say.
  hint: "It's a Fallout tabletop role-playing game you play on your own, with no games master: " +
        "you make one survivor and tell their story, rolling dice when it could go wrong.",

  setup: ui.setup,

  sel: {
    // The app's own suggestion: the Director. Point at the PANEL, not the
    // button — the check looks for the reason inside the idea, and the app
    // puts "why" in a paragraph beside the button, not within it. Aimed at the
    // button alone this reported "an idea doesn't say why it is offered" on
    // three screens that do, in fact, say why.
    idea: "div:has(> [data-bot=next-step]), div:has(> [data-bot=next-step-note])",
    reason: "small, [aria-describedby], .opacity-70, .opacity-80",
    // The per-screen "What to do here" panel is the reminder of what you know.
    remind: "[data-bot=screen-hint]",
  },

  // Wording that belongs in the rulebook, not in the middle of a screen. The
  // Codex IS the rulebook, so it is allowed them (see accept, below).
  talk: ["pg\\.\\s*\\d", "\\bp\\.\\s*\\d+\\b", "as per the (rules|rulebook)", "\\bsee chapter\\b", "\\bper the book\\b"],

  // So `understand play` meets every kind of result rather than whatever the
  // dice happen to give: a Critical, a Complication, a pass and a failure.
  dice: [[D20, 1], [D20, D20], [D20, 5], [D20, 19]],

  // The game's own rule about itself: on the play screen there must always be a
  // next move named, or an explicit note saying why there is not. That promise
  // is the whole reason a beginner can play without reading the book.
  extra: `() => {
    if (!/^\\/?(round)?$/.test(location.pathname.replace(/^\\/+|\\/+$/g, "") || "round")) return [];
    if (document.querySelector("[data-bot=next-step], [data-bot=next-step-note]")) return [];
    if (document.querySelector("[data-bot=vitals]")?.dataset.botCombat === "true") return [];
    return [{ id: "no-next", what: "The play screen names no next move, and says nothing about why not" }];
  }`,

  screens: [
    // Every screen the pictures cover, with what it should leave you knowing.
    ...ui.screens.map((s) => ({ ...s, truth: TRUTH[s.name] })),

    // ---- the moments a game puts in front of you that no tab does ----
    {
      name: "A roll that worked",
      open: resultFrom(({ tn }) => [tn, tn]),
      truth:
        "Both dice came in at or under the Target Number, so the test passed. The screen says so " +
        "and lists what you get for it. Nothing to decide: read it and press Acknowledge.",
    },
    {
      name: "A roll that failed",
      open: resultFrom(({ tn }) => [Math.min(D20 - 1, tn + 1), Math.min(D20 - 1, tn + 1)]),
      truth:
        "Both dice came in over the Target Number, so the test failed. Failing is a normal part of " +
        "the story, not a mistake you made and not the end of the game — the Round carries on. " +
        "Read what happened and press Acknowledge.",
    },
    {
      name: "A Critical — the best a die can do",
      open: resultFrom(() => [1, D20 - 1]),
      truth:
        "A natural 1 is a Critical Success: it counts as two Successes rather than one. You did " +
        "better than you needed to. Read it and press Acknowledge; any Successes over the " +
        "Difficulty may buy you something extra.",
    },
    {
      name: "Something went wrong — a Complication",
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        await toResolver(u);
        await rollWith(u, [D20, D20]);
        await u.wait(600);
      },
      truth:
        "A natural 20 never succeeds and brings trouble with it: a Complication. The app offers " +
        "you the things that could go wrong and you pick one — you have to pick to carry on. It is " +
        "part of the story, not a penalty for playing badly.",
      ask: "You rolled badly. Is the game over, or has something else happened?",
    },
    {
      name: "The end of a Round — writing it up",
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        // Press the Director on until the Round reaches its Journal stage.
        // The marker caught this never arriving: the Action stage's own way on
        // is "Finish this Round → write it up", which the Director does not
        // offer, so the loop pressed FIND SUPPLIES for ever and the write-up
        // moment went unphotographed. Take that button when it appears.
        for (let i = 0; i < 30; i++) {
          const stage = await u.eval(() => document.querySelector("[data-bot=vitals]")?.dataset.botStage);
          if (stage === "journal") break;
          const finish = u.page.locator("[data-bot=end-actions]:not([disabled])");
          if (await finish.count()) {
            await finish.first().click({ timeout: 4000 }).catch(() => {});
            await u.wait(500);
            continue;
          }
          const director = u.page.locator("text=DO THIS NEXT").locator("xpath=ancestor::*[self::div][1]").locator("button").first();
          if (!(await director.count())) break;
          await director.click({ timeout: 4000 }).catch(() => {});
          await u.wait(450);
          for (const word of ["OK", "Acknowledge", "Continue", "Done", "ENDURE!"]) {
            await tapByName(u, word, { optional: true }).catch(() => {});
            await u.wait(150);
          }
        }
        await u.wait(400);
      },
      truth:
        "The Round is over and this is where you write down what happened, in your own words — " +
        "that is the point of the game. The app offers a line if you would rather not write. " +
        "Finishing here starts the next Round.",
    },
    {
      name: "Coming back the next day",
      async open(u) {
        // Play a little, then shut the app and open it again, as a person does.
        await u.tap("nav-round");
        await u.wait(400);
        const director = u.page.locator("text=DO THIS NEXT").locator("xpath=ancestor::*[self::div][1]").locator("button").first();
        if (await director.count()) { await director.click({ timeout: 4000 }).catch(() => {}); await u.wait(600); }
        await clearTheWay(u, 4);
        await u.page.goto(new URL("/index.html", u.page.url()).href, { waitUntil: "load" });
        await u.wait(900);
      },
      truth:
        "Your game was still there. Nothing was lost by closing the app, there is nothing to load " +
        "or save by hand, and the Round screen picks up exactly where you left off — the big " +
        "button still names your next move.",
      ask: "You closed this app yesterday. Has anything been lost?",
    },
    {
      name: "At death's door",
      async open(u) {
        await u.tap("nav-stats");
        await u.wait(400);
        // The character sheet's own stepper, pressed until the Dweller drops.
        for (let i = 0; i < 40; i++) {
          const hp = await u.eval(() => Number(document.querySelector("[data-bot=vitals]")?.dataset.botHp));
          if (!hp || hp <= 0) break;
          if (!(await tapByName(u, "Lose 1 HP", { optional: true }).catch(() => false))) break;
          await u.wait(120);
        }
        await u.wait(700);
      },
      truth:
        "Your Dweller has reached 0 HP. It is YOUR decision whether this is where their story " +
        "ends: the questions on screen are there to help you choose. You can live on at 1 HP, " +
        "spend all your Luck on a Miraculous Escape, or decide this is the end.",
      ask: "Your character is at 0 health. Has the app ended your game for you?",
    },
    {
      name: "The ending — your story is over",
      async open(u) {
        await u.tap("nav-round");
        await u.wait(400);
        for (let i = 0; i < 12 && !(await u.eval(() => /End your story/i.test(document.body.innerText))); i++) {
          const director = u.page.locator("text=DO THIS NEXT").locator("xpath=ancestor::*[self::div][1]").locator("button").first();
          if (!(await director.count())) break;
          await director.click({ timeout: 4000 }).catch(() => {});
          await u.wait(450);
          for (const word of ["OK", "Acknowledge", "Continue", "Done"]) {
            await tapByName(u, word, { optional: true }).catch(() => {});
            await u.wait(150);
          }
        }
        await tapByName(u, "End your story", { optional: true, wait: 2000 }).catch(() => {});
        await u.wait(400);
        if (!(await u.eval(() => /Settle Down/i.test(document.body.innerText)))) {
          await tapByName(u, "End your story", { optional: true }).catch(() => {});
          await u.wait(300);
        }
        // Not tapByName: that anchors the whole accessible name, and this
        // button carries a second line ("Stop wandering. You found somewhere
        // worth staying."), so an anchored match never finds it.
        await u.page.getByRole("button", { name: /Settle Down/i }).first()
          .click({ timeout: 4000 }).catch(() => {});
        await u.wait(1200);
      },
      truth:
        "You chose to stop wandering, and this is the Epilogue — the last page of this Dweller's " +
        "story. You can read it back and keep it: \"Export my story\" saves the whole thing. " +
        "Ending is a choice you make, not something the game does to you.",
    },
  ],

  // Looked at and allowed, with the reason.
  accept: [
    // The Codex is the rulebook itself: page numbers are the book's own, and a
    // reader looking a rule up wants them.
    { kind: "rulebook-talk", screen: "codex", why: "the Codex is the rulebook — its page numbers are the book's own" },
    // The game's vocabulary is the book's vocabulary, settled with the owner
    // and recorded under the UX bots' `jargon` accept: the Codex carries the
    // whole book searchably rather than glossing every word inline.
    { kind: "game-word", why: "the game's words are the rulebook's words; the Codex carries the book searchably" },

    // At 0 HP the book puts the decision in the player's hands, and the three
    // ways on ARE the way out: live on at 1 HP, spend all your Luck on a
    // Miraculous Escape, or end the story. A dismiss button would be a fourth
    // answer the rules do not have. The check looks for close/back/cancel
    // wording and rightly finds none.
    { kind: "no-way-out", screen: "death", why: "at 0 HP the three choices are the way out; the book gives no fourth" },

    // The free log is a scrollable textarea holding the Vault-Tec record and
    // every round write-up. It is long by design and scrolls; nothing is lost.
    { kind: "cut-off", screen: "journal", why: "the terminal log is a scrolling box, not truncated text" },
  ],
};
