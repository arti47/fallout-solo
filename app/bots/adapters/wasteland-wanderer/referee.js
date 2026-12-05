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

/** Things that must always hold, from the vitals the header shows. */
function vitals(v) {
  if (!v) return [];
  const hp = num(v.hp), hpmax = num(v.hpmax), maxhp = num(v.maxhp), rads = num(v.rads);
  const ap = num(v.ap), apmax = num(v.apmax), lp = num(v.lp), lpmax = num(v.lpmax);
  const out = [];
  if (hp !== null && hp < 0) out.push({ rule: "health.hp-bounds", message: `HP is negative (${hp})` });
  if (hp !== null && hpmax !== null && hp > hpmax) out.push({ rule: "health.hp-bounds", message: `HP ${hp} is above the maximum ${hpmax}` });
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

module.exports = { num, resolve, roll, vitals, travel, ROLL_RULES, VITALS_RULES };
