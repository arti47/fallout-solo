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
  { id: "create.hp", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 68",
    rule: "Starting Hit Points are 5 + the Endurance Attribute." },
  { id: "level.endurance-hp", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 69",
    rule: "Maximum Health Points are equal to 5 + END, so Endurance bought later with the S.P.E.C.I.A.L. Training Perk raises maximum HP with it." },
  { id: "create.supplies", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 69",
    rule: "A new Dweller leaves the Vault with exactly 2 Supplies." },
  { id: "create.level", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 61",
    rule: "A new Dweller starts at Level 1." },
  { id: "create.ap-start", status: "checked", cite: "Rulebook — Chapter 6, Quests, p. 146",
    rule: "Action Points are earned in play; a new Dweller starts with 0." },
  { id: "create.special", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 61",
    rule: "Every Attribute starts at 4 and creation distributes exactly 12 more points, none above 10 — so a finished Dweller totals 40." },
  { id: "create.luck-points", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 68",
    rule: "Starting Luck Points are the Luck Attribute halved, rounded up." },
  { id: "create.skills", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 64-68",
    rule: "A G.O.A.T. result sets skill ranks, Intelligence grants that many more, no rank goes above 5, and exactly 2 Skills are Tagged. (Which G.O.A.T. template was rolled is not on screen, so the caps and the Tag count are what can be checked, not the total.)" },
  { id: "create.quest", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 70-73, p. 148-149",
    rule: "Stage 7 rolls a Main Quest Goal and a Blocker, and the Blocker sits on a Map Square. WHICH ones you roll is the story and cannot be judged — but they must be a Goal and a Blocker the book actually has, so the names are checked against its two tables.",
    // This rule was "manual", on the reasoning that "which Goal and Blocker you
    // roll is the story the game is about — there is no right answer to check".
    // True of the choice, false of the outcome: the first-user sweep found the
    // one-tap start handing out the placeholder "Unknown Goal" to roughly a
    // third of new characters, because the die was rolled inside a find()
    // predicate. Nothing caught it, because nothing was looking.
    // A rule is only manual when NOTHING about it can be checked.
    note: "Upgraded from manual after the 2026-12-10 first-user sweep." },

  // ------------------------------------------------------------------- Chapter 4: the Skill Test
  { id: "test.tn", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 62",
    rule: "A test's Target Number is the governing Attribute plus the Skill's Rank." },
  { id: "test.successes", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 62",
    rule: "Roll 2d20; each die at or under the Target Number is one Success." },
  { id: "test.critical", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 76",
    rule: "A Critical Success counts as two Successes: a Natural 1, or — with a Tagged Skill — a die at or under the Skill's Rank." },
  { id: "test.complication", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 86",
    rule: "A Natural 20 is always a Complication, including on a test that passes." },
  { id: "test.pass", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 62",
    rule: "The test passes when Successes are at least the Difficulty." },
  { id: "test.luck", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 94",
    rule: "Trying your Luck tests against the Luck Attribute: at or under is a Critical Success, over is a Complication." },
  { id: "test.difficulty-frozen", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 62",
    rule: "A test is judged against the Difficulty it was rolled against; resolving it must not change that number." },
  { id: "test.ap-reroll", status: "checked", cite: "Rulebook — Chapter 6, Quests, p. 146",
    rule: "Spending 1 AP re-rolls ONE die; it cannot be re-rolled again and you must accept the second result. The Test is unchanged, so its Target Number and Difficulty survive it." },

  // ----------------------------------------------------------------- Chapter 4: health and death
  { id: "health.hp-bounds", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 206",
    rule: "Hit Points never fall below 0 nor rise above the current maximum." },
  { id: "health.rads", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 221",
    rule: "Radiation Damage reduces maximum Hit Points, to a floor of 1." },
  { id: "health.ap-cap", status: "checked", cite: "Rulebook — Chapter 6, Quests, p. 146",
    rule: "Action Points never exceed the Agility Attribute, and never fall below 0." },
  { id: "health.lp-bounds", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 196",
    rule: "Luck Points never exceed their maximum, and never fall below 0." },
  { id: "health.survive", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 97",
    rule: "Surviving an Injury — living on, or a Miraculous Escape — must leave you alive, above 0 HP." },
  { id: "health.injury", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 227",
    rule: "Being reduced to 0 Hit Points also Suffers an Injury." },
  { id: "health.endure", status: "checked", cite: "Rulebook — Chapter 5, Telling Your Story, p. 126",
    rule: "Endure is a Reaction triggered by Suffering Damage, and the Difficulty of the Test starts equal to the Damage Suffered. The book then names several things that each take 1 off it: the Dodger Perk (pg.154), Moving Target, and the Padded, Rubber lined, Asbestos lining and Hazard coating armour mods (pg.168-169). Checked as: never harder than the Damage, and never easier than the modifiers the app names account for." },

  // ------------------------------------------------------------------------- Chapter 4: combat
  { id: "combat.oppose", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 98",
    rule: "An Oppose test's Difficulty is the foe's Threat. A target's buffs (cover, burrowed, cloaked) only add to it, but the Finesse (pg.154) and Awareness Perks, the Armor Piercing and Shredding weapon mods (pg.168) and the Moment of Silence Combat State each take 1 off. Checked as: it starts at the Threat, and falls no further than the modifiers the app names account for." },
  { id: "combat.threat", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 293",
    rule: "Succeeding on an Oppose Defeats the Foe, who is removed from Combat." },
  { id: "combat.loot", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 293",
    rule: "Each Defeated Foe is looted once, and only once you are no longer In Danger." },
  { id: "combat.ways-out", status: "manual", cite: "Rulebook — Chapter 7, Appendices, p. 249",
    rule: "A fight can end by Slaughter, Talking Down, Outwitting or Fleeing, each with its own test.",
    why: "Which way out to take is the player's call; the bots exercise all of them but there is no correct choice to check." },
  { id: "combat.states", status: "manual", cite: "Rulebook — Chapter 7, Appendices, p. 318",
    rule: "A Combat State changes the terms of the fight for as long as it lasts.",
    why: "The states are prose effects (radiation, darkness, a dead end); their wording is applied by the player." },

  // --------------------------------------------------------------- Chapter 5: the shape of a Round
  { id: "round.stages", status: "checked", cite: "Rulebook — Chapter 4, How to Play, p. 104",
    rule: "A Round runs Travel, then Encounter, then Action, then Journaling, in that order, then begins again." },
  { id: "round.travel-cost", status: "checked", cite: "Rulebook — Chapter 5, Telling Your Story, p. 108",
    rule: "Travel spends 1 Supply, or 2 Hit Points when you have none." },
  { id: "round.travel-adjacent", status: "checked", cite: "Rulebook — Chapter 5, Telling Your Story, p. 108",
    rule: "You may only travel to a Location adjacent to the one you are in." },
  { id: "round.encounter", status: "manual", cite: "Rulebook — Chapter 5, Telling Your Story, p. 116",
    rule: "Arriving somewhere triggers an Encounter rolled on the Encounter table.",
    why: "Which Encounter you roll is the story; the app's own roll is covered by the data audit, not by play." },
  { id: "round.one-action", status: "checked", cite: "Rulebook — Chapter 5, Telling Your Story, p. 120",
    rule: "Each Action may be taken once per Round." },
  { id: "round.journal", status: "manual", cite: "Rulebook — Chapter 5, Telling Your Story, p. 128",
    rule: "A Round ends by writing it up in the Journal.",
    why: "What you write is the point of the game and cannot be judged." },
  { id: "round.irradiated", status: "checked", cite: "Rulebook — Chapter 5, Telling Your Story, p. 111",
    rule: "Completing any Safe Action in an irradiated Location inflicts 1 Radiation Damage." },

  // ------------------------------------------------------------------------- Chapter 6: quests
  { id: "quest.side-reward", status: "manual", cite: "Rulebook — Chapter 5, Telling Your Story, p. 125",
    rule: "Completing a Side Quest pays its reward, plus 1 XP and 1 Luck Point.",
    why: "The rewards are table-rolled prose; the XP and LP side of it is a gap, not this rule." },
  { id: "quest.blocker", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 151",
    rule: "Clearing the Main Quest Blocker rolls d20 and adds your Level on the Clear Blocker table. (Not a Skill Test — an earlier wording here said 'a test', which the book does not; Chapter 5 calls the Action itself a declaration, and the roll is the table lookup.)" },
  { id: "quest.ending", status: "manual", cite: "Rulebook — Chapter 5, Telling Your Story, p. 142",
    rule: "A story ends by completing the Main Quest, settling down, or dying — each opening the Epilogue.",
    why: "Choosing to end is the player's; the three endings are covered by the UX bots' end-story task." },

  // --------------------------------------------------------------- Chapter 4/7: economy and growth
  { id: "econ.non-negative", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 160",
    rule: "Supplies and Caps never fall below 0." },
  { id: "econ.level", status: "checked", cite: "Rulebook — Chapter 3, Character Creation, p. 61",
    rule: "Level is never below 1, and XP is never negative." },
  { id: "growth.perk", status: "checked", cite: "Rulebook — Chapter 7, Appendices, p. 150-157",
    rule: "A Perk may only be taken when its stated Requirements are met. (Checked as enforcement: no Perk is offered as takeable whose own displayed Requirement the sheet's S.P.E.C.I.A.L. and Level do not meet. Whether the displayed table matches the book is the Chapter 7 data audit's question — a referee copy was attempted and abandoned, because the book's Perk list OCRs inconsistently (AGL/AGI, LUC/LCK) and only 31 of 41 entries parse, so a transcribed table would fail a correct app.)" },
];
