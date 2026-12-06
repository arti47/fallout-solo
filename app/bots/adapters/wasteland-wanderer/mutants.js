/* wasteland-wanderer mutants — planted bugs that prove the referee's checks actually bite
   (npx play-bots mutate). Each one is injected into the bundle *as it is served*; the files on
   disk are never touched. A mutant the bots do not catch is a weak check, not a passing app.

   These patch the minified bundle, so `find` is minifier output (`a`, `r`, `o`, `t`, `n` are
   mangled names). That is deliberate — the mutant has to break the code the browser really runs —
   but it means a build that renames those locals makes a mutant **stale**, which `mutate` reports
   as a failure rather than a pass. A stale mutant is a signal to re-read the bundle and re-pin the
   string, not to delete the mutant.

   `combat.threat` and `combat.loot` have no mutant, though both are checked and
   a full campaign exercises them (12 and 6 times). `play-bots mutate` always
   plays the QUICK profile, and on its fixed seed the bots never win an Oppose —
   the one fight is a lone Deathclaw at Threat 5 — so neither rule's check ever
   gets a chance to fire and both mutants came back "missed" meaning "never
   tried". Deepening the quick profile (16 -> 36 beats), running two sessions and
   making the bots attack the weakest foe first all failed to change that. No
   mutant is better than one that reports a weak check when the truth is an
   unreached code path; prove these two with `npm run bots` instead.

   Only rules a short quick run reliably exercises are planted here. Breaking the Natural-20
   Complication, the AP cap or the no-Supplies travel cost would be caught only if a run happened to
   roll a 20, overfill AP or run dry — a "missed" verdict would then mean "never tried", not "weak
   check", which is worse than not planting it. Those rules say so in rules.js instead. */

module.exports = [
  {
    id: "successes-not-counted",
    rule: "test.successes",
    file: "assets/index-*.js",
    // Each die at or under the Target Number is one Success (pg.62).
    find: "r<=t&&(a+=1)",
    replace: "r<=t&&(a+=0)",
  },
  {
    id: "crit-worth-one",
    rule: "test.critical",
    file: "assets/index-*.js",
    // A Critical Success is worth TWO Successes (pg.76).
    find: "r<=n?a+=2:",
    replace: "r<=n?a+=1:",
  },
  {
    id: "pass-off-by-one",
    rule: "test.pass",
    file: "assets/index-*.js",
    // The test passes when Successes are at least the Difficulty (pg.62);
    // this makes it need one more than the book asks for.
    find: "passed:a>=r,excess:",
    replace: "passed:a>r,excess:",
  },
  {
    id: "oppose-ignores-threat",
    rule: "combat.oppose",
    file: "assets/index-*.js",
    // An Oppose test's Difficulty is the foe's Threat (pg.98). This starts it
    // one higher, so it no longer derives from the foe in front of you.
    find: "sol:c,difficulty:o,baseDifficulty:s",
    replace: "sol:c,difficulty:o,baseDifficulty:s+1",
  },
  {
    id: "difficulty-moves-after-the-roll",
    rule: "test.difficulty-frozen",
    file: "assets/index-*.js",
    // A test is judged against the Difficulty it was rolled against (pg.62).
    // This reports a different one on the result panel than the roll faced —
    // the shape of the real bug the bots found on their first run.
    find: '"data-bot-difficulty":$e,"data-bot-successes":M.successes',
    replace: '"data-bot-difficulty":$e+1,"data-bot-successes":M.successes',
  },
  {
    id: "special-spread-wrong",
    rule: "create.special",
    file: "assets/index-*.js",
    // Creation starts every Attribute at 4 and spends exactly 12 more, so a
    // finished Dweller totals 40 (pg.61). This reports one point too many.
    find: '"data-bot-s":u.S',
    replace: '"data-bot-s":u.S+1',
  },
  {
    id: "rads-ignore-max-hp",
    rule: "health.rads",
    file: "assets/index-*.js",
    // Radiation Damage reduces maximum Hit Points (pg.221). This reports a
    // maximum that no longer matches max HP minus Rads.
    find: '"data-bot-hpmax":Math.max(1,t-n)',
    replace: '"data-bot-hpmax":Math.max(1,t-n)+1',
  },
];
