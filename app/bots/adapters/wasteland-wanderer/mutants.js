/* wasteland-wanderer mutants — planted bugs that prove the referee's checks actually bite
   (npx play-bots mutate). Each one is injected into the bundle *as it is served*; the files on
   disk are never touched. A mutant the bots do not catch is a weak check, not a passing app.

   These patch the minified bundle, so a `find` string has to match minifier output. Wherever an
   anchor made of things minification KEEPS will do — a string literal like "data-bot-hpmax", or a
   property name in an object literal like `baseDifficulty:` — use that and PREFIX the value
   (`"x":` -> `"x":1+`) rather than naming the mangled local after it. Four of these are pinned that
   way and should survive ordinary edits.

   The two that break arithmetic inside `runSkillTest` have no literal near them, so they still pin
   mangled names (`a`, `r`, `n`, `t`) and will go **stale** when a build reassigns those. `mutate`
   reports a stale mutant as a failure, not a pass; the fix is to re-read the bundle and re-pin,
   never to delete the mutant. This has happened once already: `difficulty-moves-after-the-roll`
   pinned `$e`, an unrelated CombatView edit shifted it to `Qe`, and the mutant silently stopped
   testing anything until the next run caught it.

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
    find: "baseDifficulty:",
    replace: "baseDifficulty:1+",
  },
  {
    id: "difficulty-moves-after-the-roll",
    rule: "test.difficulty-frozen",
    file: "assets/index-*.js",
    // A test is judged against the Difficulty it was rolled against (pg.62).
    // This makes the roll button advertise a different Difficulty from the one
    // the result reports — the shape of the real bug the bots found on their
    // first run.
    //
    // Anchored only on string literals ("roll-go" and the attribute names),
    // which minification keeps, and it leaves the local that follows untouched
    // by prefixing rather than naming it. The first version of this mutant
    // pinned the minified local `$e`; an unrelated edit to CombatView shifted
    // the minifier's name assignment to `Qe` and the mutant went stale. Prefer
    // a literal anchor over a mangled name wherever one exists.
    find: '`roll-go`,"data-bot-difficulty":',
    replace: '`roll-go`,"data-bot-difficulty":1+',
  },
  {
    id: "special-spread-wrong",
    rule: "create.special",
    file: "assets/index-*.js",
    // Creation starts every Attribute at 4 and spends exactly 12 more, so a
    // finished Dweller totals 40 (pg.61). This reports one point too many.
    find: '"data-bot-s":',
    replace: '"data-bot-s":1+',
  },
  {
    id: "no-injury-at-zero-hp",
    rule: "health.injury",
    file: "assets/index-*.js",
    // Being reduced to 0 HP also Suffers an Injury (pg.227). This drops the
    // Injury on the floor instead of recording it.
    //
    // The first attempt shifted the header's count ("data-bot-injuries":-1+)
    // and was MISSED — rightly. The check compares the count before and after
    // going down, and a constant offset moves both readings equally, so the
    // difference is unchanged. A relative check cannot be broken by an offset;
    // break the behaviour it measures.
    find: "addInjury:t=>e(e=>({injuries:[...e.injuries,t]",
    replace: "addInjury:t=>e(e=>({injuries:e.injuries",
  },
  {
    id: "three-tag-skills",
    rule: "create.skills",
    file: "assets/index-*.js",
    // Creation Tags exactly two Skills (pg.64-68).
    find: '"data-bot-tags":',
    replace: '"data-bot-tags":1+',
  },
  {
    id: "rads-ignore-max-hp",
    rule: "health.rads",
    file: "assets/index-*.js",
    // Radiation Damage reduces maximum Hit Points (pg.221). This reports a
    // maximum that no longer matches max HP minus Rads.
    find: '"data-bot-hpmax":',
    replace: '"data-bot-hpmax":1+',
  },
];
