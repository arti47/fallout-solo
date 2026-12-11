/* wasteland-wanderer referee — the 2d20 engine of *Fallout: Wasteland Wanderer*, worked out again
   from the RULEBOOK (Data/4.md, "How to Play"), never from the app's own skillTest.ts. The bots
   read what the screen shows for a test and this re-derives what it should have been.

   The rules, from Chapter 4:
     - Target Number = the governing Attribute + the Skill's Rank.
     - Roll 2d20. Each die equal to or under the TN is one Success.
     - A Critical Success is worth TWO Successes, and comes either from a Natural 1 or, with a
       Tagged Skill, from rolling at or under the Skill Rank. Only one Critical per die.
     - A Natural 20 is always a Complication — including on a test that still passes.
     - The test passes when Successes >= Difficulty.
     - Trying your Luck (pg.94): the TN is the Luck Attribute; at or under is a Critical Success,
       over is a Complication.                                                                    */

const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const bool = (v) => v === true || v === "true";
const list = (v) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean).map(Number);

/** Re-derives a test's outcome from its dice, TN, crit threshold and Difficulty. */
function resolve(rolls, tn, crit, difficulty, tryLuck) {
  let successes = 0;
  let complications = 0;
  for (const d of rolls) {
    if (tryLuck) {
      // Trying your Luck: under the Luck Attribute always crits, over always complicates.
      if (d <= tn) successes += 2;
      else complications += 1;
      continue;
    }
    if (d <= crit) successes += 2;        // Natural 1, or a Tagged roll at/under the Skill Rank
    else if (d <= tn) successes += 1;
    if (d === 20) complications += 1;     // a Natural 20 always complicates
  }
  return { successes, complications, passed: successes >= difficulty };
}

/** Every rule id this file can report against, so flows can tell ctx.verify()
 *  which rules a reading exercised even when it finds nothing wrong. */
const ROLL_RULES = ["test.tn", "test.successes", "test.critical", "test.complication", "test.pass", "test.luck"];
const VITALS_RULES = ["health.hp-bounds", "health.rads", "health.ap-cap", "health.lp-bounds", "econ.non-negative", "econ.level"];

/** Checks one test the app has just shown. `r` is the data-bot-* reading of "roll-result". */
function roll(r) {
  if (!r) return [];
  const rolls = list(r.rolls);
  const tn = num(r.tn);
  const crit = num(r.crit);
  const difficulty = num(r.difficulty);
  if (!rolls.length || tn === null || difficulty === null) return [];

  const want = resolve(rolls, tn, crit ?? 1, difficulty, bool(r.tryluck));
  const got = {
    successes: num(r.successes),
    complications: num(r.complications),
    passed: bool(r.passed),
  };
  const where = `${r.action || "test"}: rolled ${rolls.join(", ")} vs TN ${tn}` +
    `${bool(r.tryluck) ? " (Trying your Luck)" : `, crit ${crit}`}, Difficulty ${difficulty}`;

  const out = [];
  if (got.successes !== null && got.successes !== want.successes) {
    out.push({ rule: "test.successes", type: "rules", message: `${where}: the app counted ${got.successes} Successes, the rules give ${want.successes}` });
  }
  if (got.complications !== null && got.complications !== want.complications) {
    out.push({ rule: "test.complication", type: "rules", message: `${where}: the app counted ${got.complications} Complication(s), the rules give ${want.complications}` });
  }
  if (got.passed !== want.passed) {
    out.push({ rule: "test.pass", type: "rules", message: `${where}: the app says ${got.passed ? "PASSED" : "FAILED"}, the rules say ${want.passed ? "PASSED" : "FAILED"}` });
  }
  // A Natural 20 must complicate even when the test passes (pg.86).
  if (rolls.includes(20) && !bool(r.tryluck) && (got.complications ?? 0) < 1) {
    out.push({ rule: "test.complication", type: "rules", message: `${where}: a Natural 20 was rolled but no Complication was registered` });
  }
  return out;
}

/** A test must be judged against the Difficulty it was actually rolled against.
 *  `before` is the Difficulty the roll button showed, `after` the one the result
 *  panel reports. Resolving a test must not move its own target: Trade and
 *  Scavenge once added a "+1 already done this Round" modifier the instant the
 *  dice landed, so the result was judged against a number the roll never faced. */
function difficultyFrozen(before, after, what) {
  const b = num(before), a = num(after);
  if (b === null || a === null || b === a) return [];
  return [{ rule: "test.difficulty-frozen", type: "rules",
    message: `${what || "A test"} was rolled at Difficulty ${b} but the result reports Difficulty ${a} — resolving it moved its own target` }];
}

/** An Oppose test's Difficulty is the foe's Threat (pg.98).
 *  Buffs on the target only ever ADD to it — In Cover +1 against a ranged
 *  attack, Burrowed +2 unless you use Explosives, Invisible +2 — and none of
 *  the target's own buffs ever subtracts.
 *
 *  Reductions elsewhere are real and in the book, though: the Perks Finesse
 *  (pg.154) and Awareness, the Armor Piercing and Shredding weapon mods
 *  (pg.168) and the Moment of Silence Combat State all lower a Difficulty by 1.
 *  An earlier version of this check said flatly that "buffs can only raise an
 *  Oppose Difficulty" and failed a correct app the first time a Dweller rolled
 *  up Awareness. The app now NAMES each -1 it applied in `data-bot-diffmods`,
 *  so the rule can be checked exactly: the Difficulty may drop by one per
 *  named modifier and not a point further, and an unexplained drop is a bug. */
function oppose(foe, result) {
  const threat = num(foe && foe.threat);
  const base = num(result && result.basediff), d = num(result && result.difficulty);
  if (threat === null || base === null) return null;
  const buffs = String((foe && foe.buffs) || "").split("|").map((x) => x.trim()).filter(Boolean);
  const where = `Attacking ${foe.name} (Threat ${threat}${buffs.length ? `, ${buffs.join(" + ")}` : ""})`;
  const out = [];
  // The rule itself: the Difficulty of an Oppose starts as the foe's Threat.
  if (base !== threat) {
    out.push({ rule: "combat.oppose", type: "rules",
      message: `${where}: the Oppose test started at Difficulty ${base}, but the book makes it the foe's Threat (${threat})` });
  }
  // Downwards is allowed only as far as the app can account for: one point per
  // modifier it named. Upwards is the target's buffs, which are its own rule.
  const mods = String((result && result.diffmods) || "").split("|").map((x) => x.trim()).filter(Boolean);
  if (d !== null && d < base - mods.length) {
    out.push({ rule: "combat.oppose", type: "rules",
      message: `${where}: the Oppose Difficulty fell from ${base} to ${d}, ` +
        (mods.length
          ? `further than the ${mods.length} modifier(s) in play account for (${mods.join("; ")})`
          : `and nothing was named that may lower it`) });
  }
  return out;
}

/** A Round runs Travel → Encounter → Action → Journaling (pg.104), then begins
 *  again — but the book's own flowchart (pg.120) branches at the Encounter:
 *  "ARE YOU IN DANGER?" sends you to RESOLVE DANGER ACTIONS and from there
 *  straight to JOURNAL, while "no" goes to RESOLVE SAFE ACTIONS first. So
 *  encounter → journal is the danger branch, not a skipped stage.
 *  `seq` is the stages seen, in order, with repeats collapsed. */
const STAGE_NEXT = {
  travel: ["encounter"],
  encounter: ["action", "journal"],   // journal = the Danger branch (pg.120)
  action: ["journal"],
  journal: ["travel"],
};
function stageOrder(seq) {
  const out = [];
  for (let i = 1; i < seq.length; i++) {
    const from = seq[i - 1], to = seq[i];
    const legal = STAGE_NEXT[from];
    if (!legal || !STAGE_NEXT[to]) continue;        // a stage the book does not name
    if (!legal.includes(to)) {
      out.push({ rule: "round.stages", type: "rules",
        message: `A Round went ${from} → ${to}; from ${from} the book allows only ${legal.join(" or ")}` });
    }
  }
  return out;
}

/** You may only travel to a Location adjacent to the one you are in (pg.108).
 *  `offered` is every square the travel grid showed, with its own adjacency. */
function travelAdjacent(offered, landedOn) {
  const to = num(landedOn);
  if (to === null || !offered || !offered.length) return [];
  const square = offered.find((sq) => num(sq.n) === to);
  if (!square) return [];                          // not on the grid: nothing to say
  if (square.adjacent === "true" || square.current === "true") return [];
  return [{ rule: "round.travel-adjacent", type: "rules",
    message: `Travelled to Square ${to}, which the map did not mark as adjacent to where you were` }];
}

/** What the book promises a Dweller is made of (Chapter 3), read from the
 *  S.P.E.C.I.A.L. block on the character sheet and the header's own numbers. */
function creation(sp, v) {
  if (!sp || !v) return { special: [], luck: [] };
  const keys = ["s", "p", "e", "c", "i", "a", "l"];
  const vals = keys.map((k) => num(sp[k]));
  if (vals.some((x) => x === null)) return { special: [], luck: [] };
  const total = vals.reduce((a, b) => a + b, 0);
  const special = [];
  // Stage 2 (pg.61): every Attribute starts at 4 — 28 in all — and creation
  // distributes exactly 12 more, so a finished Dweller totals 40 and no
  // Attribute is under 4 or over 10.
  if (total !== 40) {
    special.push({ rule: "create.special", type: "rules",
      message: `S.P.E.C.I.A.L. totals ${total} (${keys.map((k, i) => k.toUpperCase() + vals[i]).join(" ")}); creation starts every Attribute at 4 and spends exactly 12 more, so it totals 40` });
  }
  const bad = keys.filter((k, i) => vals[i] < 4 || vals[i] > 10);
  if (bad.length) {
    special.push({ rule: "create.special", type: "rules",
      message: `${bad.map((k) => k.toUpperCase()).join(", ")} is outside the 4-10 an Attribute may hold at creation` });
  }
  // Stage 4 (pg.68): Luck Points are the Luck Attribute halved, rounded up.
  const luck = [];
  const lp = num(v.lpmax), L = num(sp.l);
  if (lp !== null && L !== null && lp !== Math.ceil(L / 2)) {
    luck.push({ rule: "create.luck-points", type: "rules",
      message: `Luck ${L} should give ${Math.ceil(L / 2)} Luck Points, but the maximum shows ${lp}` });
  }
  return { special, luck };
}

/** Each Action may be taken once per Round (pg.120). `taken` is the list the
 *  header carries before the Action resolves. */
function oneAction(taken, name) {
  const list = String(taken || "").split("|").map((x) => x.trim()).filter(Boolean);
  if (!name || !list.includes(name)) return [];
  return [{ rule: "round.one-action", type: "rules",
    message: `"${name}" resolved again in the same Round; the book allows each Action once (already taken: ${list.join(", ")})` }];
}

/** A successful Oppose Defeats a Foe, who is removed from Combat (pg.293).
 *
 *  Two Foe Special Abilities say otherwise, and both are in the book's own stat
 *  blocks, so both are allowed for here:
 *    - Extremely Tough (Super Mutant Behemoth): "the first time a Behemoth is
 *      Defeated, it takes an Action instead of being Defeated" — the app marks
 *      that with a "Tough Used" buff, which the board shows.
 *    - Meat Shield (Raider Boss, shot at range): a lower-Threat Raider dies in
 *      the Boss's place, so a DIFFERENT foe leaves the board.
 *  So what must hold is that somebody left the board, not that the target did.
 *  Foes can also arrive mid-fight (Feral Ghouls bring friends), which is why
 *  this counts each name rather than the size of the board. */
function opposeDefeats(target, result, before, after) {
  if (!target || !result || String(result.action) !== "Oppose") return [];
  if (!bool(result.passed)) return [];
  const count = (list, name) => list.filter((f) => f.name === name).length;
  const names = new Set(before.map((f) => f.name));
  const someoneLeft = [...names].some((n) => count(after, n) < count(before, n));
  if (someoneLeft) return [];
  const stillThere = after.find((f) => f.name === target.name);
  const shruggedOff = stillThere && String(stillThere.buffs || "").includes("Tough Used");
  if (shruggedOff) return [];
  return [{ rule: "combat.threat", type: "rules",
    message: `The Oppose on ${target.name} succeeded, but no Foe left the board and none is marked as having shrugged it off` }];
}

/** Loot each Defeated Foe once, and only once you are no longer In Danger
 *  (pg.293): the summary should account for every foe the fight defeated. */
function loot(end) {
  if (!end) return [];
  const defeated = num(end.defeated), spoils = num(end.spoils);
  if (defeated === null || spoils === null) return [];
  if (defeated === 0 && spoils > 0) {
    return [{ rule: "combat.loot", type: "rules",
      message: `The fight ended with no Foe Defeated but ${spoils} lot(s) of loot; only a Defeated Foe is looted` }];
  }
  // The number of ITEMS cannot be compared with the number of foes: one loot
  // roll yields several items, and a Behemoth's "Shopping Cart" rolls loot
  // twice. What the book does pin down is that loot comes from Defeated Foes.
  return [];
}

/** Stage 3 (pg.64-68): a G.O.A.T. result sets the ranks, Intelligence buys that
 *  many more, no rank goes above 5, and exactly two Skills are Tagged.
 *  Which G.O.A.T. template you rolled is not on screen, so the total cannot be
 *  pinned down; the caps and the Tag count can. */
function skills(sk) {
  if (!sk) return [];
  const out = [];
  const tags = num(sk.tags);
  if (tags !== null && tags !== 2) {
    out.push({ rule: "create.skills", type: "rules",
      message: `${tags} Skill(s) are Tagged; creation Tags exactly 2` });
  }
  const over = String(sk.ranks || "").split("|").map((x) => x.trim()).filter(Boolean)
    .map((x) => { const [name, rest] = x.split(":"); return { name, rank: parseInt(rest, 10) }; })
    .filter((x) => Number.isFinite(x.rank) && x.rank > 5);
  if (over.length) {
    out.push({ rule: "create.skills", type: "rules",
      message: `${over.map((x) => `${x.name} is Rank ${x.rank}`).join(", ")}; no Skill may exceed Rank 5 at creation` });
  }
  return out;
}

/** Reduced to 0 HP, you also Suffer an Injury (pg.227). */
function injuryTaken(before, after) {
  const b = num(before), a = num(after);
  if (b === null || a === null) return [];
  if (a > b) return [];
  return [{ rule: "health.injury", type: "rules",
    message: `Dropped to 0 HP but the Injuries list still holds ${a}; reaching 0 HP also Suffers an Injury` }];
}

/** An irradiated Location costs 1 Radiation Damage after any Safe Action
 *  (pg.111). `before` / `after` are the header's readings either side. */
function irradiatedAction(before, after) {
  if (!before || !after) return [];
  if (String(before.irradiated) !== "true") return [];
  const r0 = num(before.rads), r1 = num(after.rads);
  if (r0 === null || r1 === null) return [];
  if (r1 > r0) return [];
  return [{ rule: "round.irradiated", type: "rules",
    message: `A Safe Action completed on an irradiated square, but Rads stayed at ${r1}; the book charges 1` }];
}

/** Spending 1 AP re-rolls ONE die; it cannot be re-rolled again and you must
 *  accept the second result (pg.146). The Test itself does not change, so the
 *  Target Number and the Difficulty must survive it, and exactly one die —
 *  the worst — may differ. */
function reroll(was, now, apBefore, apAfter) {
  const before = list(was), after = list(now && now.rolls);
  if (!before.length || !after.length) return [];
  const out = [];
  if (before.length !== after.length) {
    out.push({ rule: "test.ap-reroll", type: "rules",
      message: `A re-roll changed the number of dice, ${before.length} to ${after.length}` });
    return out;
  }
  // Exactly one die may differ, and it must be the one that was worst.
  const changed = before.map((d, i) => (d === after[i] ? -1 : i)).filter((i) => i >= 0);
  if (changed.length > 1) {
    out.push({ rule: "test.ap-reroll", type: "rules",
      message: `A re-roll changed ${changed.length} dice (${before.join(", ")} → ${after.join(", ")}); 1 AP re-rolls one` });
  } else if (changed.length === 1) {
    const worst = before.indexOf(Math.max(...before));
    if (changed[0] !== worst) {
      out.push({ rule: "test.ap-reroll", type: "rules",
        message: `A re-roll replaced ${before[changed[0]]} but the worst die was ${before[worst]} (${before.join(", ")} → ${after.join(", ")})` });
    }
  }
  // The spend is 1 AP — but passing with more Successes than the Difficulty
  // asks for GAINS one back (pg.146), and the two paths bank that at different
  // moments: the Round resolver applies the outcome immediately, while combat
  // waits until the roll is applied on Continue. So the exact figure depends on
  // when you look, and only the bounds hold whenever you look: a re-roll can
  // never ADD AP on the spot, and can never cost more than the one it spends.
  const a0 = num(apBefore), a1 = num(apAfter);
  if (a0 !== null && a1 !== null) {
    if (a1 > a0) {
      out.push({ rule: "test.ap-reroll", type: "rules",
        message: `A re-roll raised AP from ${a0} to ${a1}; it costs 1 and can at best earn that 1 back` });
    } else if (a1 < a0 - 1) {
      out.push({ rule: "test.ap-reroll", type: "rules",
        message: `A re-roll took AP from ${a0} to ${a1}; it costs exactly 1` });
    }
  }
  return out;
}

/** Endure is a Reaction triggered by Suffering Damage, and "the Difficulty of
 *  this Test is equal to the Damage Suffered" (pg.126).
 *
 *  The book then names several things that lower it by 1: the Dodger Perk
 *  (pg.154), Moving Target, and the Padded / Rubber lined / Asbestos lining /
 *  Hazard coating armour mods (pg.168-169). So the Damage is where the
 *  Difficulty STARTS, not where it must stay, and the app names each -1 it
 *  applied in `data-bot-diffmods`. The Difficulty may therefore sit one point
 *  below the Damage per named modifier, never lower and never higher, and the
 *  dice themselves are refereed like any other 2d20 test. */
function endure(e) {
  if (!e) return [];
  const out = [];
  const dmg = num(e.damage), diff = num(e.difficulty);
  const mods = String(e.diffmods || "").split("|").map((x) => x.trim()).filter(Boolean);
  if (dmg !== null && diff !== null && diff > dmg) {
    out.push({ rule: "health.endure", type: "rules",
      message: `Enduring ${dmg} Damage was rolled at Difficulty ${diff}; the book sets it to the Damage Suffered` });
  }
  if (dmg !== null && diff !== null && diff < dmg - mods.length) {
    out.push({ rule: "health.endure", type: "rules",
      message: `Enduring ${dmg} Damage was rolled at Difficulty ${diff}, easier than the ` +
        (mods.length ? `${mods.length} modifier(s) in play allow (${mods.join("; ")})`
                     : `Damage Suffered, with nothing named that may lower it`) });
  }
  // The same re-derivation every other test gets.
  for (const f of roll(e)) out.push({ ...f, rule: "health.endure" });
  return out;
}

/** A Perk may only be taken when its Requirements and its Rank cap allow it
 *  (pg.150-157).
 *
 *  The referee reads the Requirement the SCREEN states for each Perk and
 *  checks it against the S.P.E.C.I.A.L. and Level the sheet shows — so this
 *  proves the app ENFORCES what it tells the player, which is the bug class
 *  that matters in play. Whether the displayed table matches the rulebook is a
 *  separate question, answered by the Chapter 7 data audit, not by this.
 *  (A referee copy of the table was attempted and abandoned: the book's Perk
 *  list is OCR'd inconsistently — AGL for AGI, LUC for LCK — and only 31 of 41
 *  entries parse, so a transcribed table would fail a correct app.) */
const ATTR_WORD = { STR: "s", PER: "p", END: "e", CHA: "c", INT: "i", AGI: "a", AGL: "a", LCK: "l", LUC: "l" };
function perkOffer(perk, sheet, level) {
  if (!perk) return [];
  // Prefer the attributes the picker tagged on the row itself: they are the
  // ones this very decision was made against. The character sheet is read once
  // at setup because the picker covers it, and a Perk pay-off can raise an
  // Attribute mid-campaign, so that reading goes stale and fails a correct app.
  const own = ["s", "p", "e", "c", "i", "a", "l"].some((k) => perk[k] !== undefined);
  const sp = own ? perk : sheet;
  if (!sp) return [];
  const req = String(perk.req || "").trim();
  if (!req || req === "None") return [];
  const lvl = num(perk.level !== undefined ? perk.level : level);
  const unmet = [];
  for (const m of req.matchAll(/([A-Z]{3})\s*(\d+)/g)) {
    const key = ATTR_WORD[m[1]];
    const have = key ? num(sp[key]) : null;
    if (have !== null && have < Number(m[2])) unmet.push(`${m[1]} ${have} < ${m[2]}`);
  }
  const lm = req.match(/Level\s*(\d+)/i);
  if (lm && lvl !== null && lvl < Number(lm[1])) unmet.push(`Level ${lvl} < ${lm[1]}`);
  if (!unmet.length) return [];
  if (String(perk.available) !== "true") return [];        // correctly withheld
  return [{ rule: "growth.perk", type: "rules",
    message: `"${perk.name}" is offered as takeable, but its own stated Requirement is not met (${unmet.join(", ")}; the screen says "${req}")` }];
}

/** Clearing the Main Quest Blocker is d20 + your Level on the CLEAR BLOCKER
 *  table (pg.151). Transcribed from the book, not from the app's questTables —
 *  the table OCRs cleanly once the "fi" ligature is normalised. */
const CLEAR_BLOCKER = [
  [1, 20, "New Blocker"], [21, 23, "Failure"], [24, 26, "Sacrifice"],
  [27, 29, "Guilt"], [30, 32, "Change"], [33, 35, "Unforeseen Consequences"],
  [36, 38, "Pyrrhic Victory"], [39, 41, "Broken Bonds"], [42, 44, "Redemption"],
  [45, 47, "Reunion"], [48, 50, "Unexpected Reward"],
];
function clearBlocker(res, level) {
  if (!res) return [];
  const die = num(res.die), total = num(res.total), lvl = num(level);
  if (die === null || total === null) return [];
  const out = [];
  if (die < 1 || die > 20) {
    out.push({ rule: "quest.blocker", type: "rules", message: `Clear Blocker rolled a d20 of ${die}` });
  }
  if (lvl !== null && total !== die + lvl) {
    out.push({ rule: "quest.blocker", type: "rules",
      message: `Clear Blocker totalled ${total} from a ${die} at Level ${lvl}; the book adds your Level (${die + lvl})` });
  }
  const band = CLEAR_BLOCKER.find(([lo, hi]) => total >= lo && total <= hi);
  const want = band ? band[2] : CLEAR_BLOCKER[CLEAR_BLOCKER.length - 1][2];
  if (String(res.name) !== want) {
    out.push({ rule: "quest.blocker", type: "rules",
      message: `Clear Blocker totalled ${total} and gave "${res.name}"; the table's ${total} band is "${want}"` });
  }
  return out;
}

/** Things that must always hold, from the vitals the header shows. */
function vitals(v) {
  if (!v) return [];
  const hp = num(v.hp), hpmax = num(v.hpmax), maxhp = num(v.maxhp), rads = num(v.rads);
  const ap = num(v.ap), apmax = num(v.apmax), lp = num(v.lp), lpmax = num(v.lpmax);
  const out = [];
  if (hp !== null && hp < 0) out.push({ rule: "health.hp-bounds", message: `HP is negative (${hp})` });
  if (hp !== null && hpmax !== null && hp > hpmax) {
    // Say where the maximum came from: "above the maximum 1" on its own sent me
    // hunting through every writer of hp and maxHp for an hour.
    out.push({ rule: "health.hp-bounds",
      message: `HP ${hp} is above the maximum ${hpmax} (${maxhp} max HP minus ${rads} Rads), at Level ${v.level}, Round ${v.round}` });
  }
  // Radiation Damage reduces maximum HP (pg.96).
  if (maxhp !== null && rads !== null && hpmax !== null && hpmax !== Math.max(1, maxhp - rads)) {
    out.push({ rule: "health.rads", message: `Max HP shows ${hpmax}, but ${maxhp} max minus ${rads} Rads is ${Math.max(1, maxhp - rads)}` });
  }
  if (ap !== null && apmax !== null && ap > apmax) out.push({ rule: "health.ap-cap", message: `AP ${ap} is above Agility ${apmax}` });
  if (ap !== null && ap < 0) out.push({ rule: "health.ap-cap", message: `AP is negative (${ap})` });
  if (lp !== null && lpmax !== null && lp > lpmax) out.push({ rule: "health.lp-bounds", message: `Luck Points ${lp} are above the maximum ${lpmax}` });
  if (lp !== null && lp < 0) out.push({ rule: "health.lp-bounds", message: `Luck Points are negative (${lp})` });
  if (num(v.supplies) !== null && num(v.supplies) < 0) out.push({ rule: "econ.non-negative", message: `Supplies are negative (${v.supplies})` });
  if (num(v.caps) !== null && num(v.caps) < 0) out.push({ rule: "econ.non-negative", message: `Caps are negative (${v.caps})` });
  if (num(v.level) !== null && num(v.level) < 1) out.push({ rule: "econ.level", message: `Level is below 1 (${v.level})` });
  if (num(v.xp) !== null && num(v.xp) < 0) out.push({ rule: "econ.level", message: `XP is negative (${v.xp})` });
  return out;
}

/** Travel costs 1 Supply, or 2 HP when you have none (pg.108). */
function travel(before, after) {
  if (!before || !after) return [];
  const s0 = num(before.supplies), s1 = num(after.supplies);
  const h0 = num(before.hp), h1 = num(after.hp);
  if (s0 === null || s1 === null) return [];
  // Hunter and other effects can add Supplies on the way, and an irradiated
  // square can cost HP, so only the "no Supplies at all" case is pinned down.
  if (s0 === 0 && h0 !== null && h1 !== null && h1 > h0) {
    return [{ rule: "round.travel-cost", type: "rules", message: `Travelled with no Supplies and HP went up (${h0} → ${h1}); the rules cost 2 HP` }];
  }
  return [];
}

/** Every Dweller leaves the Vault with a Goal and a Blocker rolled off the
 *  book's tables (pg.148-149). The names are transcribed from the rulebook, so
 *  this catches a placeholder reaching the player -- which is exactly what the
 *  first-user sweep found: the Goal was looked up with the die called inside a
 *  `find()` predicate, re-rolling once per row, so roughly a third of one-tap
 *  characters began with "Unknown Goal". ("Destabalised" is the book's own
 *  spelling, pg.148.) */
const QUEST_GOALS = "Abandoned,Water Shortage,Vengeance,Missing People,Mysterious Signal,A Cure,The Ultimate Weapon,End the Slavers,Reunited,Peace,Power Failure,Warmachine,Destabalised,Legend Hunter,Heist,Find Paradise,Expose the Enclave,Find the Secret,National Treasure,Cult Slayer".split(",");
const QUEST_BLOCKERS = "Unknown Location,Guarded,Restricted Area,Locked Down,Irradiated,Mobile,Cost,Hunted,Politics,Split".split(",");
function quest(q) {
  if (!q) return [];
  const out = [];
  const goal = String(q.goal || "").trim();
  const blocker = String(q.blocker || "").trim();
  if (goal && !QUEST_GOALS.includes(goal)) {
    out.push({ rule: "create.quest", type: "rules",
      message: `The Main Quest Goal reads "${goal}", which is not one of the book's 20 Goals` });
  }
  if (blocker && !QUEST_BLOCKERS.includes(blocker)) {
    out.push({ rule: "create.quest", type: "rules",
      message: `The Main Quest Blocker reads "${blocker}", which is not one of the book's 10 Blockers` });
  }
  return out;
}

module.exports = { quest, num, resolve, roll, vitals, travel, difficultyFrozen, oppose, opposeDefeats, stageOrder, travelAdjacent, creation, skills, reroll, endure, perkOffer, clearBlocker, injuryTaken, irradiatedAction, oneAction, loot, ROLL_RULES, VITALS_RULES };
