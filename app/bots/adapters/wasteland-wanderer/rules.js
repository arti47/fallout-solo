/* wasteland-wanderer rules inventory — every rule *Fallout: Wasteland Wanderer* defines that a bot
   could meet in play, written from the RULEBOOK (Data/3.md … Data/7.md), never from the app's code
   or the referee.

   Each rule is marked:
     checked  — referee.js (or the adapter's setup) tests it, and reports through ctx.verify(…)
     manual   — the book leaves it to the player's judgement, or it is pure flavour: no machine can
                say it is wrong. The reason says which.
     gap      — testable, but the referee does not test it yet. The reason says what is missing.

   The point of the inventory is that a green run says "covers N of M rules", not just "clean".
   A `checked` rule that never fired in a run is "not exercised": that run proves nothing about it. */

module.exports = [
  // ---------------------------------------------------------------- Chapter 3: character creation
  { id: "create.hp", status: "checked", cite: "pg.68",
    rule: "Starting Hit Points are 5 + the Endurance Attribute." },
  { id: "create.supplies", status: "checked", cite: "pg.69",
    rule: "A new Dweller leaves the Vault with exactly 2 Supplies." },
  { id: "create.level", status: "checked", cite: "pg.61",
    rule: "A new Dweller starts at Level 1." },
  { id: "create.ap-start", status: "checked", cite: "pg.146",
    rule: "Action Points are earned in play; a new Dweller starts with 0." },
  { id: "create.special", status: "gap", cite: "pg.61",
    rule: "Every Attribute starts at 4 and creation distributes exactly 12 more points, none above 10.",
    why: "The bots take the one-tap quick start, which cannot produce an illegal spread; the wizard's own per-stage guard is not driven by a bot yet." },
  { id: "create.luck-points", status: "gap", cite: "pg.68",
    rule: "Starting Luck Points are the Luck Attribute halved, rounded up.",
    why: "The header exposes LP and its maximum, but the referee does not re-derive the maximum from Luck." },
  { id: "create.skills", status: "gap", cite: "pg.64-68",
    rule: "A G.O.A.T. result sets skill ranks, Intelligence grants that many more (no rank above 5), and exactly 2 skills are Tagged.",
    why: "No bot walks Stage 3 by hand; the quick start always produces a legal set." },
  { id: "create.quest", status: "manual", cite: "pg.70-73",
    rule: "Stage 7 rolls a Main Quest Goal and a Blocker, and the Blocker sits on a Map Square.",
    why: "Which Goal and Blocker you roll is the story the game is about — there is no right answer to check." },

  // ------------------------------------------------------------------- Chapter 4: the Skill Test
  { id: "test.tn", status: "checked", cite: "pg.62",
    rule: "A test's Target Number is the governing Attribute plus the Skill's Rank." },
  { id: "test.successes", status: "checked", cite: "pg.62",
    rule: "Roll 2d20; each die at or under the Target Number is one Success." },
  { id: "test.critical", status: "checked", cite: "pg.76",
    rule: "A Critical Success counts as two Successes: a Natural 1, or — with a Tagged Skill — a die at or under the Skill's Rank." },
  { id: "test.complication", status: "checked", cite: "pg.86",
    rule: "A Natural 20 is always a Complication, including on a test that passes." },
  { id: "test.pass", status: "checked", cite: "pg.62",
    rule: "The test passes when Successes are at least the Difficulty." },
  { id: "test.luck", status: "checked", cite: "pg.94",
    rule: "Trying your Luck tests against the Luck Attribute: at or under is a Critical Success, over is a Complication." },
  { id: "test.difficulty-frozen", status: "gap", cite: "pg.62",
    rule: "A test is judged against the Difficulty it was rolled against; resolving it must not change that number.",
    why: "The bug that motivated this (auto-modifiers moving after the dice land) is fixed and covered by a mutant, but the referee reads only the final panel, so it cannot see a mid-resolution change on its own." },
  { id: "test.ap-reroll", status: "gap", cite: "pg.146",
    rule: "Spending 1 AP re-rolls the worst die, and the result is re-judged against the same Difficulty.",
    why: "The bots acknowledge results rather than buying re-rolls, so the path is never taken." },

  // ----------------------------------------------------------------- Chapter 4: health and death
  { id: "health.hp-bounds", status: "checked", cite: "pg.206",
    rule: "Hit Points never fall below 0 nor rise above the current maximum." },
  { id: "health.rads", status: "checked", cite: "pg.221",
    rule: "Radiation Damage reduces maximum Hit Points, to a floor of 1." },
  { id: "health.ap-cap", status: "checked", cite: "pg.146",
    rule: "Action Points never exceed the Agility Attribute, and never fall below 0." },
  { id: "health.lp-bounds", status: "checked", cite: "pg.196",
    rule: "Luck Points never exceed their maximum, and never fall below 0." },
  { id: "health.survive", status: "checked", cite: "pg.97",
    rule: "Surviving an Injury — living on, or a Miraculous Escape — must leave you alive, above 0 HP." },
  { id: "health.injury", status: "gap", cite: "pg.227",
    rule: "Dropping to 0 Hit Points inflicts an Injury rolled on the Injury table.",
    why: "The bots clear the death panel but do not check that an Injury was recorded against the table." },
  { id: "health.endure", status: "gap", cite: "pg.214",
    rule: "Enduring tests against the incoming damage as its Difficulty; passing prevents it.",
    why: "The bots press ENDURE and read the panel, but the referee does not re-derive the Endure Difficulty from the damage." },

  // ------------------------------------------------------------------------- Chapter 4: combat
  { id: "combat.oppose", status: "gap", cite: "pg.98",
    rule: "An Oppose test's Difficulty is the foe's Threat.",
    why: "Threat is exposed on each foe, but the referee does not yet tie it to the Difficulty the attack rolled against." },
  { id: "combat.threat", status: "gap", cite: "pg.295",
    rule: "A foe is defeated when its Threat reaches 0.",
    why: "The bots watch foes leave the board but do not re-derive Threat loss from each hit." },
  { id: "combat.loot", status: "gap", cite: "pg.99",
    rule: "Defeated foes are looted once the fight is over, not during it.",
    why: "The end-of-fight summary lists spoils; the referee does not check they match the foes defeated." },
  { id: "combat.ways-out", status: "manual", cite: "pg.249",
    rule: "A fight can end by Slaughter, Talking Down, Outwitting or Fleeing, each with its own test.",
    why: "Which way out to take is the player's call; the bots exercise all of them but there is no correct choice to check." },
  { id: "combat.states", status: "manual", cite: "pg.318",
    rule: "A Combat State changes the terms of the fight for as long as it lasts.",
    why: "The states are prose effects (radiation, darkness, a dead end); their wording is applied by the player." },

  // --------------------------------------------------------------- Chapter 5: the shape of a Round
  { id: "round.stages", status: "gap", cite: "pg.104",
    rule: "A Round runs Travel, then Encounter, then Action, then Journaling, in that order.",
    why: "The bots follow the Director through the stages, but the referee does not assert the order itself." },
  { id: "round.travel-cost", status: "checked", cite: "pg.108",
    rule: "Travel spends 1 Supply, or 2 Hit Points when you have none." },
  { id: "round.travel-adjacent", status: "gap", cite: "pg.108",
    rule: "You may only travel to a Location adjacent to the one you are in.",
    why: "The travel grid marks which squares are adjacent; the referee does not check the square actually reached was one of them." },
  { id: "round.encounter", status: "manual", cite: "pg.116",
    rule: "Arriving somewhere triggers an Encounter rolled on the Encounter table.",
    why: "Which Encounter you roll is the story; the app's own roll is covered by the data audit, not by play." },
  { id: "round.one-action", status: "gap", cite: "pg.120",
    rule: "Each Action may be taken once per Round.",
    why: "The Director will not offer an Action twice in a Round, so the bots never attempt it; the rule is enforced by the control, not observed by the referee." },
  { id: "round.journal", status: "manual", cite: "pg.128",
    rule: "A Round ends by writing it up in the Journal.",
    why: "What you write is the point of the game and cannot be judged." },
  { id: "round.irradiated", status: "gap", cite: "pg.111",
    rule: "Completing any Safe Action in an irradiated Location inflicts 1 Radiation Damage.",
    why: "The referee watches Rads in the header but does not tie a rise to the Location's truths." },

  // ------------------------------------------------------------------------- Chapter 6: quests
  { id: "quest.side-reward", status: "manual", cite: "pg.125",
    rule: "Completing a Side Quest pays its reward, plus 1 XP and 1 Luck Point.",
    why: "The rewards are table-rolled prose; the XP and LP side of it is a gap, not this rule." },
  { id: "quest.blocker", status: "gap", cite: "pg.130",
    rule: "The Main Quest's Blocker is cleared by a test against the Clear Blocker table.",
    why: "The bots reach the Blocker rarely and the referee does not re-derive its Difficulty." },
  { id: "quest.ending", status: "manual", cite: "pg.142",
    rule: "A story ends by completing the Main Quest, settling down, or dying — each opening the Epilogue.",
    why: "Choosing to end is the player's; the three endings are covered by the UX bots' end-story task." },

  // --------------------------------------------------------------- Chapter 4/7: economy and growth
  { id: "econ.non-negative", status: "checked", cite: "pg.160",
    rule: "Supplies and Caps never fall below 0." },
  { id: "econ.level", status: "checked", cite: "pg.61",
    rule: "Level is never below 1, and XP is never negative." },
  { id: "growth.perk", status: "gap", cite: "pg.7-1",
    rule: "Levelling up spends XP on a Perk whose requirements you meet.",
    why: "The bots take the app's own 'choose a Perk for me', which cannot pick an illegal one; a hand-picked Perk is not driven." },
];
