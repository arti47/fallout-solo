# Fallout: Wasteland Wanderer - Solo RPG Companion App

## App Description
A digital companion and virtual game master for the "Fallout: Wasteland Wanderer" solo roleplaying game. This application digitizes the entire Pip-Boy Sheet experience, automates dice rolling and rule calculations, and acts as the "Notepad" for the player's journal, allowing them to focus entirely on storytelling and exploration.

### Key Features Implemented:
- **Digital Pip-Boy Interface**: Tracks Stats (HP, Luck, AP, Level), Inventory (Supplies, Caps, Gear), Data (NPCs, Quests), and an interactive 25-square Map grid.
- **Automated Character Creation**: Guides the player through the 7 stages of character creation.
- **2d20 Dice Roller Engine**: Handles Skill Tests by calculating Target Numbers automatically, accounting for Tag skills (criticals), and registering complications.
- **Complete Book Data** (`src/data/`): All rulebook tables transcribed — full bestiary (39 stat blocks with special abilities, `bestiary.ts`), all ~40 perks (`perks.ts`), complete loot/economy tables with item values, conditions, and modifications (`lootTables.ts`), full NPC + Dangerous NPC generation (`npcTables.ts`), the complete side-quest pipeline with all 18 goal types and narrative prompts plus all 10 main-quest blockers and the Clear Blocker table (`questTables.ts`), location/encounter generation with narrative questions (`encounters.ts`), injuries/Miraculous Escape/reputation/Known Vaults/foe-encounter tables (`characterTables.ts`), and all Pick-a-Path action definitions (`actions.ts`).
- **In-App Codex** (`src/data/codex.ts`, `src/pages/CodexTab.tsx`): The full rulebook text bundled into the app (7 chapters as raw markdown imports) with a searchable chapter browser in a dedicated Codex tab.
- **Integrated Journal**: A built-in rich text notepad for the player to log their story, complete with auto-tagging for mechanical actions (e.g., `[SYSTEM] Consumed Stimpak. Effects applied.`).
- **Retro Custom Modals**: All native browser alerts and confirms have been stripped out and replaced with a global custom retro-themed Pip-Boy Modal system (`GlobalModal.tsx` powered by `uiState.ts`).
- **Save State Management**: Local Storage persistence with an "Export/Import Save" feature.

---

## Current Architecture & State for AI Assistants

The app lives in `app/` (Vite + React 19 + TypeScript + Tailwind + zustand). Build check: `cd app && npm run build`. Deployed to GitHub Pages (project site at base `/fallout-solo/`) via `.github/workflows/deploy.yml` on push to `main`.

### Working conventions (standing rules)
- **Always merge finished work to `main`.** Feature work is developed on the assigned branch, then merged into `main` (which auto-deploys via the Pages workflow). Don't leave completed work stranded on a branch.
- **Always keep this `CLAUDE.MD` current.** Whenever the app's architecture, flow, or major features change, update this file in the same change so it never drifts from the code.

### State Management (`src/store/`)
- `gameState.ts`: `zustand` + `persist` (localStorage key `wasteland-wanderer-storage`). Holds character (stats, perks, injuries, description), inventory (gear with `value`/`condition`/`mods`), world (`sectorData` per-square: explored/settlement/faction/icon/truths/reputation), round engine state (`round`, `day`, `stage`, `inDanger`, `currentEncounter`, `scavengedThisRound`, `tradedThisRound`, `nextTestModifier`), quests (`mainQuest` incl. blocker location/Hunted threshold, `sideQuests`), `npcs`, combat (`activeFoes`, `combatState`, log), and settings (`soundEnabled`, `tutorialEnabled`, `seenTutorials`). `getInitialGameData()` is the single source of fresh-character defaults (used by Hard Reset). XP accumulates and is spent via `addPerk` (1 XP = 1 Perk = +1 Level).
- `uiState.ts`: unpersisted overlay state for `<GlobalModal>` (alert/confirm). NOTE: GlobalModal closes BEFORE invoking callbacks so chained confirms survive.

### Pages / Tabs (`src/pages/`)
- **RoundTab** (primary play surface): the guided Travel → Encounter → Take Action → Journal loop. Contains the `ActionResolver` (2d20 tests with best-skill preselection, auto-detected modifiers, reputation modifier, Try-Your-Luck, AP spends, selectable complications with applied effects via the choice-effect interpreter, Trade shop, Mod & Repair workbench, one-tap smart Rest), encounter auto-population (parses `[FOE]`/`[NPC]`/`[SIDE QUEST]`/`[CHEM]` tokens into real game objects), side-quest completion with real rewards (`applyQuestReward`), Clear Blocker flow, Mobile/Hunted travel rolls, and on-demand location generation/conversion for any map square. **Combat is hosted inline**: when `combatActive`, RoundTab renders `<CombatView>` in place (no tab navigation). The **Encounter stage** shows an auto danger verdict with a one-tap override, an "Add to scene" menu for the GM generators, and prominent Fight / Talk Down / Outwit / Flee choices (see the Encounter → Combat flow section below).
- **CombatTab**: hidden `/combat` route (not in the nav) — a quick-skirmish sandbox that spins up a random fight and renders `<CombatView>`. The canonical encounter → combat flow lives in RoundTab.
- **StatsTab**: vitals, S.P.E.C.I.A.L., skills, perks/injuries list, Make Camp, and a Level Up button (opens the perk picker) whenever XP ≥ 1.
- **InventoryTab**: caps/supplies/gear, equip + consume (effects applied).
- **DataTab**: GEN panel (10 one-tap generators, all persisted + journaled), real quest log (main + side with DROP), persistent Known NPCs roster, save export/import, story export, sound/tutorial toggles, Hard Reset.
- **MapTab**: legacy free-roam map view (the Round tab is the guided path).
- **JournalTab**: the story log (typing ticks; auto `[SYSTEM]` entries from everywhere).
- **CodexTab**: searchable rulebook browser with real table rendering.
- **CharacterCreation** (`creation/Step1-7`): book-exact wizard; stages auto-advance when complete (points spent, tags picked, gear chosen). Finishing navigates to `/round` (not `/stats`) so a new player lands in the game loop on the Round 1 briefing.

### Components (`src/components/`)
- **EpilogueModal** (`EpilogueModal.tsx`): the guided ending — four Epilogue prompts (`type: 'epilogue'`), Export Story, then an explicit, separate "Begin a new Dweller" wipe. Opened by Main Quest completion, Settle Down, and `DeathModal`; closing it always keeps the character.
- **CombatView** (`CombatView.tsx`): the redesigned, self-contained combat UI rendered inline by RoundTab (and by the hidden CombatTab sandbox). Persistent HUD (HP bar, AP/LP, equipped weapon & armor, per-foe Threat/status, Combat State banner), tap-a-foe-to-attack with auto-best-weapon (one-tap change), equal-billing action modes (Attack/Slaughter/Outwit/Talk Down/Flee), pre-roll AP/Luck boosts + post-roll re-roll, dice-reveal-then-verdict, an "enemy turn" beat, Endure/Complication as spotlight modals, and a victory/talk/flee summary card. Wraps the pure `combatEngine.ts` logic; takes an `onExit(toStage)` callback. **GlobalModal** (alert/confirm), **SkillTestModal** (manual 2d20 widget), **OracleWidget** (book dice logic + Cheat the Oracle), **MuseWidget** (the Wanderer's Muse d100 Elements Meaning Table — see below), **DeathModal** (Death questions, Miraculous Escape, epilogue), **LevelUpModal** (perk picker with prerequisite checks), **TutorialOverlay** (route-driven first-visit tips), **dice/DiceRoller** (3D physics d20s).

### Utils (`src/utils/`)
- `skillTest.ts` (pure 2d20 engine: TN, tag crits, Try-Your-Luck, re-roll-worst-die), `perkEffects.ts` (machine-readable Perk effects + the pure helpers the engine calls — Perks are mechanical, not cosmetic), `combatEngine.ts` (foe turns as declarative effects; ~25 special abilities; defeat rules; loot), `sound.ts` (Web Audio SFX, respects `soundEnabled`), `storyExport.ts` (Markdown compile).

### Data (`src/data/`)
All book tables as typed data (see Phase 1 below) plus `guide.ts` (the "Start Here" how-to-play chapter — start/sustain/end, surfaced as Codex chapter 0) and `codex.ts` (chapters 1–6 from cleaned markdown in `codex/`, **chapter 7 generated at runtime from the typed data** by `codexAppendix.ts` — never edit a chapter7.md, it doesn't exist).

---

## Source Material (`Data/` folder)

The complete "Fallout: Wasteland Wanderer" rulebook lives in the `Data/` folder as extracted markdown. These files are the **single source of truth** for all game rules, tables, and lore. The end goal is for the app to be **completely self-contained**: every table, stat block, perk, action, and lore chapter from these files must exist inside the app — both as functional game data (`src/data/`) and as readable Codex text.

- `Data/1.md` — Chapter 1: Introduction. The three Pip-Boy Sheet tabs, 25-square map setup (central Vault + 4 Impassable squares).
- `Data/2.md` — Chapter 2: The Wasteland of America. Setting lore: regions, all factions with plot hooks, story themes.
- `Data/3.md` — Chapter 3: Character Creation. All 7 stages with every sub-table (Vault Experiment, Population, Reputation, Vault Dweller NPC, Known Vaults, G.O.A.T., Skill Items, Goal/Blocker tables) plus Advancement rules.
- `Data/4.md` — Chapter 4: How to Play. Skill Tests, crits/complications, AP, Truths, The Oracle, Luck Points, Health/Damage/Radiation, Injuries, Death, Miraculous Escape, Combat flow, Combat States.
- `Data/5.md` — Chapter 5: Telling Your Story. The Round loop (Travel → Encounter → Take Action → Journal), location generation, danger rules, and the full Action stat blocks (Approach, Clear Main Quest Blocker, Complete Side Quest, Endure, Explore, Meet, Rest, Patch Up, Level Up, Find Supplies, Mod/Repair, Scavenge, Trade, Outwit, De-escalate, Oppose, Slaughter, Retreat), journaling guidance and Epilogues.
- `Data/6.md` — Chapter 6: Quests. The Side Quest pipeline (Reward → Goal → Location).
- `Data/7.md` — Chapter 7: Appendices. All Perks, Clear Blocker table, every roll table (locations, encounters, combat states, quantity, conditions, modifications, loot, supplies, chems, weapons, armor, oddities, scrap, NPC generation, Dangerous NPCs, side quest rewards + 18 goal-type tables, factions, injuries, Miraculous Escape, reputation), and all ~30 Foe stat blocks (Creatures, Super Mutants, Feral Ghouls, Robots, Raiders, Institute, Brotherhood of Steel, Zetans).

---

## Complete Roadmap

**Strategy: Data first, then engine.** Phase 1 achieves full content parity with the rulebook (all tables transcribed into typed data files + the Codex). Later phases build the automated engine on top of that data. Polish features (tutorial, 3D dice, audio, export) come after parity.

### Phase 1: Full Book-Data Parity (the foundation) — ✅ COMPLETE
Transcribe **everything** in `Data/*.md` into typed data files under `src/data/`. No simplifications, no truncated tables — every entry matches the book.
- **Perks** (`perks.ts`): All ~35 perks with Ranks, Requirements (attribute/level prerequisites), and machine-readable effect descriptors.
- **Complete Bestiary** (`bestiary.ts` rewrite): All ~30 foe stat blocks with exact Threat values, full Aggressive/Cautious/Crafty action ranges, weapon variants, and special abilities (Flight, Small, Burrower, Immunities, Extremely Tough, Charging Laser, Coordinate Fire, Chain That Binds, Meat Shield, suicider detonation, etc.) as structured data.
- **Complete Loot & Economy tables** (`lootTables.ts` expansion): Full Armor/Ranged/Melee/Thrown tables with item Values, Conditions (full 20-entry table), Modifications (armor + weapon mods with effects), Chems (with values + descriptions), Supplies (20 foods), Caps, Oddities, Scrap (2d20 table), Quantity table, and Ammunition rules.
- **Complete NPC generation** (`npcTables.ts` rewrite): Full name lists (feminine/masculine/surnames from the book), Age, the dual Odds/Evens Demeanor table, two-roll Distinctive Features, Profession, Secrets, Truths, and the Faction table. Plus the full **Dangerous NPC** system: Threat, faction Special Abilities, Weapons, and Group tables.
- **Complete Quest system data** (`questTables.ts` rewrite): The full Side Quest pipeline — Reward table (30 entries incl. Mystery re-rolls), Goal Type table (18 categories), all ~180 goals **with their narrative prompt questions**, Location rules, and the full 10-type Main Quest Blocker table (Unknown Location, Guarded, Restricted Area, Locked Down, Irradiated, Mobile, Cost, Hunted, Politics, Split) with their unique mechanics. Plus the Clear Blocker table (level-scaled d20+Level results).
- **Encounters & Locations** (`encounters.ts` expansion): Inhabitants Generator (settlement spacing rules), Icons, Wasteland/Settlement Truths, full Settlement/Wasteland Encounter tables **with their narrative questions**, Combat States with mechanical effects, Irradiated location rules.
- **Character systems data** (new files): Injury table (2d20 location + type), Miraculous Escape table, Settlement Reputation table (incl. Vilified/Idolized), Known Vaults list, Foe Type generator + all per-faction Foe Generation tables.
- **Action definitions** (`actions.ts`): All Pick-a-Path actions as structured data: goal, difficulty, solutions (Attribute + Skill pairs), suggested modifiers, success/failure outcomes, additional successes, potential complications — for Approach, Explore, Meet, Rest, Patch Up, Level Up, Find Supplies, Mod & Repair, Scavenge, Trade, Complete Side Quest, Clear Main Quest Blocker, Outwit, De-escalate, Oppose, Slaughter, Retreat, and the Endure reaction.
- **In-App Codex** (new tab): A searchable chapter browser containing the cleaned-up full text of all 7 chapters — lore, rules explanations, designer notes, examples, factions, and themes — so the physical book is never needed. Bundle the `Data/*.md` content (cleaned of OCR artifacts) into the app.

### Phase 2: Character Creation — Exact Book Match — ✅ COMPLETE
Rebuild the creation wizard so all 7 stages match the book precisely, using the Phase 1 data:
- Stage 1 with all six steps: Experiment, Population, Reputation, **Linked NPC (4 rolls on the Vault Dweller NPC table)**, Vault Number + Region, with **Known Vaults** as pickable presets (Vault 3, 101, 111, etc.).
- S.P.E.C.I.A.L.: all start at 4, +12 points, max 10, with Balanced/Focused/Specialized presets.
- Skills: G.O.A.T. roll/pick **or** self-assign (15 + INT ranks, max 5), then +INT bonus ranks for G.O.A.T. path, 2 Tag skills.
- HP = 5 + END; Luck Points = ⌈LCK/2⌉.
- Starting equipment: pick two skills with rank 3+, plus 2 Supplies.
- Character description prompts (name/appearance/personality/motivation) written into the Journal.
- Main Quest: Goal table, full 10-type Blocker table with unique mechanics, Blocker Location on map edge.

### Phase 3: The Guided Round Engine — ✅ COMPLETE
Implemented in `src/pages/RoundTab.tsx` (the "Round" tab — the primary play surface), `src/utils/skillTest.ts` (pure 2d20 engine), `src/components/LevelUpModal.tsx` (perk picker with prerequisite checking), and an upgraded `OracleWidget` (book dice logic + Cheat the Oracle). Round/stage/danger state, perks, injuries, NPCs, and side quests live in `gameState.ts`. XP is now spent via Level Up (1 XP = 1 Perk = +1 Level) per the book.
Make the app drive play as a **fully guided, stage-by-stage round loop** (virtual game master):
- **Round structure**: The app walks the player through Travel → Encounter → Take Action → Journal each round, with a visible round/stage indicator.
- **Travel**: Adjacent-only movement (no diagonals), auto-deduct 1 Supply (or lose 2 HP), Impassable squares blocked, auto-generate new locations (Inhabitants → Faction for settlements → Icon → Truth), prompts for "Flesh it Out" questions, Irradiated location radiation automation.
- **Encounters**: Auto-generate Settlement/Wasteland encounters on arrival, with the encounter's narrative question surfaced as a journal prompt. Auto-generate Foes (Foe Type → faction table), NPCs (full pipeline, +1 XP for new NPCs), Dangerous NPCs, and Blocker Encounters at Blocker Locations.
- **Danger state**: The app determines Safe vs In Danger and restricts the action list accordingly (Safe Actions vs Dangerous Actions), enforcing rules like "one Scavenge per round" and Trade only in settlements.
- **Action resolution**: Every action runs through the 2d20 engine with auto-calculated TN, difficulty modifiers from Truths (player toggles applicable ones), AP gain/spend, Additional Success menus, and complication prompts.
- **Luck Points**: All three spend modes automated — Cheat the Oracle, Play the Odds (table-roll adjust), Try your Luck (LCK as TN with auto crit/complication).
- **The Oracle**: Quick-access widget available everywhere (Likely / 50-50 / Unlikely with correct dice logic), integrated with Luck Point re-rolls.
- **Smart Journal**: Round-based entries with in-game date stamps, auto-inserted prompts from encounters/quests/clear-blocker results, `[SYSTEM]` tags, and a guided **Epilogue** flow on death or Main Quest completion.
- **XP & Leveling**: Auto XP from new NPCs, Side Quests (1 XP), Main Quest blockers (incl. Luck Point awards), Level Up action with full perk picker (prerequisite checking). *(Perk effects were only actually wired into the engine later — see the Full-App Fidelity & Interaction Audit below.)*

### Phase 4: Full Combat & Character-State Automation — ✅ COMPLETE
Combat engine in `src/utils/combatEngine.ts` (foe turns as declarative effects, ~25 special abilities automated) driven by the rebuilt `CombatTab.tsx` (Oppose/Slaughter/Outwit/De-escalate/Retreat, Endure interrupt, threat-order turns, per-foe loot rules, Combat State automation). Injuries/death/Miraculous Escape in `DeathModal.tsx` + auto 2d20 injury rolls with overkill. RoundTab gained Mobile/Hunted blocker travel rolls, side-quest map markers + completion (+XP/+LP/reputation step), reputation modifiers on social tests, the Trade shop (Value pricing, double-on-failure), and the Mod & Repair workbench (scrap/caps cost, mod/condition operations). Ammo Box redemption fires on Out-of-Ammo complications.
- **Combat engine**: Alternating turns in Threat order; auto-rolled d20 foe actions resolved from stat-block data including special abilities (spawning, fleeing, burrowing, charging lasers, coordinated fire, detonations, Extremely Tough, Meat Shield, etc.); abstracted range/movement truths; Combat State generation with mechanical effects; Oppose / Slaughter / Outwit / De-escalate / Retreat / Approach all engine-resolved; **Endure reaction** triggered automatically on damage; looting defeated foes (incl. Always Carrying / Shopping Cart rules).
- **Injuries**: Auto 2d20 injury rolls (location + type, with overkill modifier), injuries tracked as Truths, Patch Up integration, the Death questions surfaced as a guided prompt, and the **Miraculous Escape** table (spend all Luck Points).
- **Radiation**: Radiation Damage as both HP loss and stacking max-HP-reduction Injury; RadAway/Rad-X/armor interactions.
- **Reputation**: Per-settlement reputation tracked (Hostile → Cautious → Neutral → Friendly, plus Vilified/Idolized), auto-rolled on first visit, modified by quests, and applied as a modifier in Barter/Speech tests.
- **Full economy**: Trade action with book pricing math (Value = stacks of caps, condition/mod surcharges, failure pricing), Mod & Repair with scrap/caps costs and pay-an-expert option, ammo as "Out of Ammo" truths with Ammo Box redemption, item conditions/mods with mechanical effects on tests.
- **Map & quest integration**: Quest markers on the grid for Side Quest locations, Blocker Locations (incl. Mobile blocker movement and Hunted pursuit rolls), and radio-signal/border-town encounter effects.

### Phase 5: Polish & Experience — ✅ COMPLETE
- **Vault-Tec Onboarding Tutorial**: `TutorialOverlay.tsx` shows a contextual tip the first time each tab is visited (tracked in `seenTutorials`); toggleable in Data → SYS.MGMT.
- **3D Dice Roller Module**: physics-based d20s (`components/dice/DiceRoller.tsx`, react-three-fiber + cannon) used by the Skill Test and Oracle widgets.
- **Audio Effects**: `utils/sound.ts` — Web Audio-synthesized SFX (no asset files): geiger bursts on radiation, dice rattle, success/failure chimes, damage thuds, foe-defeat hits, level-up arpeggio, consume gulp, terminal typing ticks. Mute toggle in Data → SYS.MGMT (`soundEnabled`).
- **Story Export**: `utils/storyExport.ts` compiles character sheet, vault origin, quests, NPCs, explored-map summary, and the full Journal into a downloadable Markdown file (Data → "Export Story").

**ALL ROADMAP PHASES COMPLETE.** The app is fully self-contained: every table, stat block, perk, action, and lore chapter from `Data/*.md` exists as typed game data and readable Codex text, with the guided round loop, full combat engine, and economy built on top.

---

## Post-Roadmap UX & Automation Pass — ✅ DONE

Player-feedback driven improvements after the roadmap (design principle: **automatic and context-sensitive; only ask when a choice genuinely matters**):

- **Self-resolving encounters**: encounter text is parsed for `[FOE]`/`[CREATURE]`/`[RAIDERS]`/`[SUPER MUTANT]`/`[ROBOT]`/`[DANGEROUS NPC]`/`[NPC]`/`[SIDE QUEST]`/`[CHEM]` tokens and everything is generated/saved automatically; scenario text is parsed into real combatants (`parseFoesFromScenario`, plural-aware); the "Are you in Danger?" check pre-answers itself.
- **Context-filtered actions**: the Action stage only shows actions that are legal/relevant right now (Trade in settlements, Scavenge once per round in wasteland/hostile towns, Patch Up/Rest only when hurt or injured, Meet only with an NPC present, Level Up only with XP). Clear Blocker is a dedicated button at the Blocker square.
- **Auto-detected modifiers**: irradiated locations, prior scavenging, already-traded, Explore's per-Truth difficulty, settlement reputation on social tests, and the carried `nextTestModifier` all apply themselves (each toggleable off).
- **Choice-effect interpreter** (`resolveChoiceEffect` in RoundTab): complications and choice outcomes are buttons whose effects actually apply (damage, supplies, injuries via 2d20 roll, foe spawns + danger, loot, truths, ammo-box redemption, weapon break, next-test modifiers). Combat has the same selectable-complication panel.
- **Auto-pick when obvious**: Patch Up heals when uninjured / treats when at full HP (asks only when both matter); Explore failure auto-spends a Supply before HP; Rest is a one-tap smart heal (settlement = caps first, wasteland = supplies only).
- **Real quest rewards**: `applyQuestReward` delivers caps/weapons/armor/chems/supplies/XP/reputation/mods/Power Armor; "Information" reveals adjacent unexplored squares; "Nothing…" spawns a revenge quest; Blocker Bypass marks the Main Quest.
- **Generator toolkit**: Data tab GEN panel (NPC +1 XP, Dangerous NPC, NPC Group, Foes, Side Quest, Combat State, Loot, Chem, Faction, Truth — all persisted + journaled) and on-demand **settlement/wasteland generation or conversion on any non-impassable map square** (for Restricted Area / Politics blockers etc.).
- **Flow fixes**: combat auto-returns to the Round (Retreat → Journal stage), creation stages auto-advance when complete, best-skill/best-weapon pre-selection with TNs shown, dice timing ~2.5× faster, Codex fully de-OCR'd (no page references anywhere; ch.7 generated from data).

**Known intentional behaviors**: Hard Reset resets in-memory state before clearing storage (race-proof); manual NPC generation grants the book's +1 XP; complications remain a player choice by design.

---

## Encounter → Combat Unified Flow Redesign — ✅ DONE

Reworked the encounter and combat experience into a single guided, fewer-tap flow (previously the encounter stage exposed raw GM bookkeeping and combat lived on a separate tab). Rules math, auto-detection, log flavor, and tension are unchanged — only the UX and where combat renders.

- **Combat merged into the Round loop**: extracted all combat UX into `components/CombatView.tsx`, rendered inline by RoundTab when `combatActive` — no navigating to a `/combat` tab and back. `CombatView` takes `onExit('action' | 'journal')`; RoundTab passes `setStage`.
- **Guided combat turn**: tap a foe card to attack it (target + act in one gesture); best weapon auto-selected with a one-tap change chip; **equal-billing** action modes Attack / Slaughter / Outwit / Talk Down / Flee. Pre-roll boosts (spend AP for extra d20s, Try Luck) and a post-roll re-roll-worst-die, consistent with Round actions. A dice-reveal overlay shows the **actual rolls** (hit/crit/complication colored) then the verdict, gated by a short "Continue".
- **Visual-first feedback**: HP bar, per-foe Threat, hit flashes, and a brief "ENEMY TURN" beat before one foe acts. Endure (incoming damage) and Complication (pick what goes wrong) are spotlight modal overlays. A summary card (spoils / injuries taken / HP) closes the fight.
- **Encounter stage**: the 3-checkbox "Are you in Danger?" panel is replaced by an **auto danger verdict** (from the existing token auto-detection) with a one-tap override; the GM generators (Generate Foes/NPC/Dangerous NPC/Play the Odds) collapse into an **"Add to scene"** menu; a prominent **Fight** plus **Talk Down / Outwit / Flee** peers (the non-Fight peers jump to the Action stage with that dangerous action pre-opened via `enterDangerAction`).
- **Combat tab retired from nav**: `Layout.tsx` no longer lists Combat; the `/combat` route remains as a hidden quick-skirmish sandbox (`CombatTab.tsx` → `CombatView`).
- **Readability**: larger base fonts and tap targets throughout the new components while keeping the Pip-Boy/CRT aesthetic. Verified in a headless-Chromium smoke test (seed character → attack → dice reveal → foe turn) with no runtime errors.
- **Mobile nav overflow** (`Layout.tsx`): the 7-item bottom nav (Round/Stats/Inv/Data/Map/Journal/Codex) overflowed narrow phones once the base fonts were bumped — the `text-sm` + `tracking-wider` labels pushed CODEX off the right edge. Labels are now `text-[11px]` (no tracking), icons `size={20}`, items `flex-1 min-w-0` with `truncate`; verified all 7 fit at 360/390/414px with the rightmost item's edge inside the viewport. (This — not the Codex table content — was the real "Codex tab mostly outside the screen" report.)
- **Mobile Codex tables** (`CodexTab.tsx`): wide multi-column rulebook tables clipped their last columns on phones even inside an `overflow-x-auto` wrapper. A `useNarrow()` matchMedia hook (`<=640px`) now re-renders each row as a stacked label/value card (with `break-words`) on narrow viewports, keeping the real `<table>` on wide screens.

Audience target for this pass: newcomer-friendly and works on phone + desktop.

### Structured Journaling (answer-the-prompt boxes) — ✅ DONE

The game constantly poses narrative prompts, but the only place to write was one free-text terminal box. Added structured, per-prompt answer capture:

- **`components/AnswerBox.tsx`**: a reusable tappable field that expands into a **full-screen focused editor** (category tag + question on top, big autofocus textarea, Cancel/Save). Reads/writes a structured entry in the store by a **stable `id`**, so re-opening the same prompt edits the same entry (and the same `id` used in two places — e.g. encounter stage + journal stage — stays in sync).
- **Store** (`gameState.ts`): new `JournalEntry { id, type, question, answer, day, round, createdTs, updatedTs }` + `journalEntries[]`, with `upsertJournalEntry` (empty answer deletes) and `removeJournalEntry`. `type ∈ 'main' | 'side' | 'encounter' | 'oracle'`.
- **Inline boxes wired in**: encounter/scene hooks and main-quest **blocker** prompts (RoundTab encounter + journal stages, ids `enc-r{round}` / `blocker-{sector}`); **side-quest** narrative questions (RoundTab active-quest list + DataTab quests, id `sq-{index}`); **main-quest** goal reflection (DataTab, id `main-goal`); and the **Oracle** result modal (`OracleWidget`, unique `oracle-{ts}` per question, records the question asked + what the Yes/No means).
- **Journal tab** (`JournalTab.tsx`): rewritten as a **chronological timeline** (newest first) of all answered prompts with **filter chips** (All / Main / Side / Encounter / Oracle), each entry showing its colored category tag, Day/Round stamp, question, and an editable AnswerBox. The original free-form terminal log is kept below it.
- Verified headless at 390px: tap opens the editor, Save persists to the store, the entry appears in the timeline, the type filter hides non-matching entries, and no horizontal overflow.

### The Wanderer's Muse (Elements Meaning Table) — ✅ DONE

A d100 "meaning table" inspiration roller for when the story stalls — a second floating action button stacked just above the Oracle FAB (amber-themed to distinguish it from the green Oracle).

- **`data/museTable.ts`**: the 100-word Elements Meaning Table (`MUSE_WORDS`) plus `rollMuseWord()` / `rollMusePair()`. Each roll returns **two words** (two independent d100 rolls, may repeat).
- **`components/MuseWidget.tsx`**: a floating Sparkles button at `bottom-[9.25rem] left-4` (directly above the Oracle at `bottom-20`). Tapping it runs a **quick digital shuffle** (words flicker ~12 ticks, `sfx.diceRoll`→`sfx.pip`) then settles into a centered result modal showing the pair. A **free Re-roll** button re-rolls as often as you like; the raw roll is written to the free-form journal, and an **AnswerBox** (new `type: 'muse'`) records what the words mean, landing in the Journal timeline.
- **Journal wiring**: new `JournalEntryType` value `'muse'` (amber `MUSE` tag) added to `gameState.ts`, `AnswerBox` and `JournalTab` `TYPE_META`, plus a **Muse** filter chip in `JournalTab`.
- Mounted globally in `Layout.tsx` alongside `OracleWidget`. Verified headless at 390px: FAB stacks cleanly above the Oracle, roll→shuffle→result→re-roll→record→Journal-Muse-filter all work, no horizontal overflow.

### Combat FAB overlap + encounter token leak fixes — ✅ DONE

Two reported bugs, fixed together:

- **Combat controls covered by floating buttons.** The global Skill Test (bottom-right), Oracle (bottom-left), and the new Muse (bottom-left, stacked above the Oracle) FABs are `fixed`/`z-40` and rendered by `Layout` on *every* route — including while `CombatView` is up. On phones they sat directly on top of the combat action buttons (the Muse covered **Attack**, the Oracle covered the weapon chip, the Skill Test covered **Flee**), so tapping an action did nothing / opened the wrong widget — the "combat roller is stuck" report. Fix: `Layout.tsx` now hides all three FABs while `combatActive` (`{!combatActive && <…/>}`). Combat is a focused takeover with its own rollers, so the helpers aren't needed there. Verified by screenshot at 390×667 — the action row and dice reveal are now unobstructed.
- **Encounter text showed raw `[FACTION]` / `[NPC]` / `[FOE]` tokens.** `autoPopulate` (RoundTab) generated the referenced entities but left the bracket placeholders sitting in the displayed description, and `[FACTION]` was never resolved at all. Fix: as it generates each entity it now records a token→value replacement (foe names per category, the NPC's name, the Dangerous NPC's name, the Chem name, a rolled faction for `[FACTION]` — which also spawns that faction's forces and sets Danger, e.g. a Siege — and "a new Side Quest"), then substitutes them into the encounter title/description and strips any leftover bracket tokens (`[CONDITION]`, `[INJURY]`) to plain words. `autoPopulate` now returns the resolved `EncounterInfo`; both call sites (the encounter effect and Play-the-Odds) set that. Verified headless: real encounter→Fight flow shows zero raw tokens.

### Round stage-tracker mobile overflow — ✅ DONE

The Round header's stage breadcrumb (TRAVEL › ENCOUNTER › ACTION › JOURNAL) ran off the right edge on phones — JOURNAL was cut off. The pills were `flex-1` but lacked `min-w-0`, so each label's intrinsic width blocked shrinking and the row overflowed. Fix (`RoundTab.tsx`): flattened the per-stage wrapper into a `Fragment` so the pills are direct flex siblings; pills are `min-w-0` with a `truncate` label, `text-[10px]`, tighter padding/gaps, and smaller chevrons. The active stage gets `flex-[1.3]` + bold + its icon (so its label always reads in full); inactive stages are label-only (the icon is the space hog). Verified headless: no page overflow and zero clipped labels across all four stages at 360/390/414px.

### Installable PWA (Add to Home Screen) — ✅ DONE

The app opened as a plain browser bookmark on phones because it had no web app manifest. Added full install support so it launches standalone (no browser chrome):

- **`public/manifest.webmanifest`**: `display: standalone`, `start_url`/`scope` `"."` (relative → resolves to `/fallout-solo/` on GitHub Pages), portrait, `theme_color`/`background_color` `#051a05`, and icon set.
- **Icons** (`public/`): `pwa-192.png`, `pwa-512.png` (purpose `any`), `pwa-maskable-512.png` (purpose `maskable`, content in the safe zone), and `apple-touch-icon.png` (180). Design is a glowing green atomic symbol on the dark terminal background — rendered from SVG via headless Chromium (no image tooling in the repo; the `scratch-*` source files are not committed).
- **`index.html` head**: `<link rel="manifest">`, `theme-color`, `mobile-web-app-capable`, and the iOS-specific `apple-mobile-web-app-capable` / `-status-bar-style` / `-title` + `apple-touch-icon` (iOS Safari ignores the manifest for standalone, so these are required). Also added `viewport-fit=cover`.
- Root-relative `href="/manifest.webmanifest"` etc. are rewritten to the `/fallout-solo/` base by Vite at build; the manifest's own paths are relative so they resolve under the subpath at runtime. Verified all five assets serve 200 with correct content-types (manifest as `application/manifest+json`).

### Offline Service Worker + Update Toast — ✅ DONE

The PWA now has a **service worker** for full offline play plus an in-app **update prompt** (works in the browser tab and the installed/home-screen app). Implemented dependency-free (no `vite-plugin-pwa` — it doesn't target this repo's Vite 8 / rolldown toolchain), matching the hand-authored-manifest approach.

- **`vite-plugin-sw.ts`** (local build plugin, wired in `vite.config.ts`): in `generateBundle` it enumerates every emitted chunk/asset and bakes a **precache list** (app shell `index.html` + all JS/CSS) and a content-derived **`VERSION`** (sha256 of the emitted file list, 12 chars) into `dist/sw.js`. The version only changes when the built output changes, so a byte-identical rebuild produces no spurious update prompt; a real change flips the version → the browser installs a *waiting* worker. Public icons/manifest are precached best-effort (`allSettled`) so a miss never fails install. **`dist/sw.js` is generated — never hand-edit it.**
- **Service worker behavior**: `install` precaches the shell and never `skipWaiting()`s on its own (prompt model — the user decides). `activate` deletes stale `ww-cache-*` caches and claims clients. `fetch` serves SPA navigations from the precached shell (instant + offline) and does cache-first + runtime-cache for other same-origin GETs. A `SKIP_WAITING` message (from the page) activates the waiting worker.
- **`src/pwa/registerSW.ts`**: registers `${BASE_URL}sw.js` (prod only), fires `onOfflineReady` on first install and `onNeedRefresh` when a new worker reaches `installed` while one already controls the page. `applyUpdate()` posts `SKIP_WAITING`; a `controllerchange` (guarded so it only reloads on a user-triggered update, not first install) reloads the page. Checks for updates once on load (no polling).
- **`components/UpdateToast.tsx`** (mounted at App root, above all routes incl. creation): a Pip-Boy toast. Green **"New version available"** with an **Update** button (applies + reloads) and a dismiss; amber **"Ready to play offline"** shown once on first cache (auto-dismisses after 6s). `z-[70]`, bottom-centered above the nav/FABs.
- Verified end-to-end in headless Chromium: first-install offline-ready toast → SW takes control → **real offline reload still renders the app** → a second build triggers the new-version toast → tapping Update activates the new worker, reloads, and swaps to the new cache. No page errors.

---

## Onboarding the Session Arc: Start → Sustain → End — ✅ DONE

The app taught the *rules* (Codex) and ran the *loop* (Round tab), but never taught the **shape of a game**: how to begin, how to keep a story going across sessions, or how to finish one. Player report: "I still don't know how to start playing, sustaining play, and ending the game well." Three code defects were found behind that complaint, not just missing documentation.

**Guidance added**
- **`data/guide.ts` + Codex "Start Here" chapter** (`codex.ts`, `CodexTab.tsx`): a written guide in three parts — Part 1 Starting (your first round button by button, what you are actually trying to do), Part 2 Sustaining (session rhythm, the Oracle/Muse as the answer to "I don't know what happens next", threads vs. wandering, spending AP/LP/Supplies), Part 3 Ending well (the book's three endings, the Epilogue, exporting before a wipe). `CodexChapter` gained an optional `label` so chapter 0 renders as "Start Here" (amber) instead of "Chapter 0"; it is searchable alongside the rulebook.
- **Round 1 briefing** (`RoundTab`, travel stage): names the quest, the Blocker and its `!` square (or explains the Unknown-Location swap), states the first move, and links to Start Here. `CharacterCreation.handleFinish` now navigates to `/round` instead of `/stats` — creation used to end on a static stat sheet with no call to action.
- **"Where you stand"** (`RoundTab`, travel stage, rounds 2+): the Main Quest with its blocker location, open Side Quest threads with squares, a count of prompts still unanswered, and the Oracle/Muse reminder. Answers "what was I doing?" when a campaign is picked up a week later.

**The Epilogue flow** (`components/EpilogueModal.tsx`, new)
- Reachable from all three of the book's endings (pg.142): Main Quest completion, death by Injuries, and **"simply deciding to settle down"** — which had no path at all before. The latter two live in a new collapsed **"End your story"** disclosure in the Action stage (collapsed so it is never a misclick, but always findable).
- Four guided prompts written into `journalEntries` as a new `'epilogue'` type (added to `gameState.ts`, `AnswerBox`, `JournalTab` filter chips, and the export). Then **Export your story**, then — separately and explicitly — Begin a new Dweller.
- **Nothing is erased until the player chooses it.** `DeathModal.handleEndStory` used to fire a confirm and immediately wipe the character *and the entire journal*; it now opens the Epilogue. The wipe warns differently if the story has not been exported yet.

**Defects fixed**
- **`storyExport` silently dropped every structured answer.** It exported only `journalText`, so all `journalEntries` — Oracle, Muse, encounter and quest prompts, the whole point of the structured journaling feature — were missing from the export. Now emits `## The Story` (chronological, type-labelled), `## The Log` (the free-form log), and `## Epilogue` last.
- **An Unknown Location Blocker made the Main Quest permanently uncompletable.** `blockerLocation` is `null` for that blocker, so `atBlocker` was never true and neither *Clear Blocker* nor *Complete Main Quest* ever rendered — roughly 1 in 10 characters could not finish their story. Implemented the book's actual rule (pg.74): a per-quest **"Trade this reward for the information"** control on Active Side Quests re-rolls the Blocker (re-rolling further Unknown Location results) and generates a real Blocker Location.
- **Complete Main Quest was gated on standing at the blocker square.** Now lives in the "End your story" disclosure, gated only on being Safe and not already complete.

Verified headless at 360/390/414px: 34 assertions covering the briefing (both blocker variants), Where-you-stand, the endings disclosure, the Epilogue opening from settle-down *and* death, epilogue answers persisting as `type: 'epilogue'`, a real download whose Markdown contains the structured entries + Epilogue, the information-trade rewriting the blocker with +1 XP/+1 LP, that opening the Epilogue never erases the character, and no horizontal overflow. Lint count unchanged from HEAD (21 pre-existing).

---

## Full-App Fidelity & Interaction Audit — ✅ DONE

A systematic audit of the whole app against `Data/*.md`: every table checked structurally, every button clicked, every major flow driven end to end, then re-run after each fix until clean.

**Method** (harness kept for re-runs)
- `src/__audit.ts` — a build-time data audit (`npx vite build --ssr src/__audit.ts` then run the emitted JS). Checks d20 table lengths, that every ranged table resolves each roll exactly once (bestiary action ranges, foe tables, goal tables, injuries, blockers, Clear Blocker to 40, scrap 2d20 sums 2-40), that every foe the combat engine spawns exists, that actions only reference real skills, and hammers every generator thousands of times for invalid output. It is not imported by the app, so it never reaches the bundle.
- Headless Chromium passes: a button crawler (181 clicks across every route and Round stage, state reset before each click, watching for exceptions and unclickable elements) and scripted flows for creation, the round loop, every safe action, Trade, all five combat modes, Level Up, inventory, Oracle/Muse, death, and the Data generators.

**Verified correct, no change needed**: all d20/2d20 table contents and ranges (Combat States 1-20, Quantity, Injury type + location, Miraculous Escape, Reputation, Faction, Dangerous NPC weapons as 10 paired rows, Quest Rewards as Mystery + 20 named rows), the 2d20 engine, difficulty stacking, and every button on every route (no exceptions, nothing unclickable).

**Faults found and fixed**
- **All 40 Perks were cosmetic.** `perks` appeared in no game-logic path — taking one changed a label and nothing else, despite the roadmap claiming automated perk effects. Added `utils/perkEffects.ts`: machine-readable effects per perk plus pure helpers, wired into the engine. Now real: **S.P.E.C.I.A.L. Training** (+1 attribute, chooser), **Skill Mastery** (+1 Tag, chooser), **Skilled** (+2 ranks, chooser, cap 6), **Life Giver** (+3 Max HP on take), **Fast Metabolism** (+2 on every heal, via `updateHp`), **Hunter** (+1 Supply per Travel), **Bloody Mess** (d20 vs Luck on a Defeat, gibs a second Foe — die roll lives in `combatEngine.rollBloodyMess`), automatic Difficulty changes (Animal Friend, Moving Target, Awareness) shown as a toggleable cyan chip in the Action resolver and logged in combat, and free extra-die re-rolls (Ghost, Infiltrator, Black Widow/Lady Killer, Can do!) offered after a failed test at no AP cost. Perks whose trigger only the player can judge are surfaced as reminders at the right moment (Scavenge, Mod & Repair, Injury, combat). Six perks are marked `narrative` — they shape fiction, not maths.
- **Clear Blocker results 21+ did nothing.** The book's primary Main Quest resolution (pg.151) offers a real choice — take a new Blocker and keep going, or end the Quest at the cost the result names — and 42+ are unconditional wins. The app only showed an alert. Now a proper outcome panel: *Generate a new Blocker* (+1 XP, +2 Luck) versus *Succeed at your Quest* (+3 XP) or, on Failure, *Give up* — the latter two complete/abandon the quest and open the Epilogue.
- **Miraculous Escape was flavour text.** Only Grit did anything; everything else granted a flat 1 HP. Implemented: **Captured** (generates a Location, moves you there as a captive), **Fell** (moves you to an adjacent square that gains the Metro Truth), **Unconscious** (wake at the nearest settlement with a generated NPC watching over you), **Mysterious Stranger** (grants the Perk, bypassing requirements as the book says), **Dragged to Safety** (strips all equipment, adds the Dog).
- **The encounter scene did not survive a reload.** Generated foes, scene notes and the danger verdict were RoundTab component state, so closing an installed PWA mid-encounter turned a confirmed ambush into "LOOKS SAFE" and dropped the foes. Moved to the persisted store (`encounterFoes`, `encounterExtras`, `encounterDanger`, `setEncounterScene`), cleared by `completeRound`.
- **`rollChem` ignored the double-roll.** A natural 1 on the Chems table (pg.172) means "re-roll twice" — two chems. Added `rollChems()` returning every item; `rollChem()` keeps the single-item signature. Callers that should grant both (Raider/Psycho/Boss loot, the `[CHEM]` encounter token, the Chems quest reward) now do.
- **Character creation could produce an illegal character.** "Next Step" was unconditional, so you could walk past Stage 3 with unspent S.P.E.C.I.A.L. points or the wrong number of Tag skills and finish. `CharacterCreation` now gates advancement (and re-checks earlier stages at finish) on the book's invariants: a Vault, all 12 points spent, exactly 2 Tags, ranks assigned.

Lint count unchanged from `main` (21 pre-existing). Final iteration: 0 static faults, 0 flow faults, 181/181 buttons clean.

---

## Persistent Per-Screen Guidance ("What to do here") — ✅ DONE

`TutorialOverlay` fires once per tab and is then gone forever, so a player who dismissed it — or came back weeks later — had nothing on screen telling them what a screen was for. Reported directly: *"What am I supposed to do here?"* while sitting on the Encounter stage.

- **`data/screenHints.ts`**: a summary line, numbered steps and one gotcha per screen. Covers the four Round stages separately (`round-travel`, `round-encounter`, `round-action`, `round-journal` — they have completely different jobs, which a single per-tab tip could never express), plus `combat`, Stats, Inventory, Data, Map, Journal and Codex.
- **`components/ScreenHint.tsx`**: a slim bar reading "WHAT TO DO HERE" plus the one-line summary, expanded by default, tap to collapse. Muted `border-[#14FF00]/40` so it never competes with the content it explains.
- **Store**: `hintsEnabled` (default on) and `collapsedHints[]` — collapse is per screen and persists across reloads, so collapsing Stats leaves the Encounter hint open.
- **Settings**: a `Hints: ON/OFF` toggle beside the Tutorial toggle in Data → SYS.MGMT kills them wholesale for a veteran player.

This complements rather than replaces the existing pieces: `TutorialOverlay` is still the first-visit tip, the Round 1 briefing still names your quest, "Where you stand" still tracks open threads, and the Codex "Start Here" chapter is still the long explanation. The hint is only the signpost.

Verified headless: the bar and correct summary on all six reference tabs and all four Round stages, collapse persisting per screen across a reload, one screen's collapse not affecting another, the global toggle hiding everything, and no horizontal overflow at 360/390/414px.

---

## Book Tokens → Readable Prose — ✅ DONE

Reported in play: the Encounter read **"Two Terry Weaver settlers are arguing…"**. The rulebook writes `[NPC]` as a cross-reference ("generate an [NPC]"), so splicing a generated name straight in produced broken English wherever the token sat in an *attributive* position rather than a name position.

- **`utils/tokens.ts`** (new): `resolveTokens` substitutes a token **and** re-derives the indefinite article in front of it (so "a [FOE]" becomes "an Assaultron", not "a Assaultron"); `stripTokens` reduces anything left to a plain word, keeping acronyms upper-case (`[NPC]` → "NPC", never "Npc"); `renderTokens` does both. `indefiniteArticle` knows that letter-initial acronyms are spoken with a leading vowel ("an NPC"). `RoundTab`'s local resolver was replaced by this.
- **14 encounter texts rewritten** (`encounters.ts`) so every `[NPC]`/`[DANGEROUS NPC]` token sits where a name reads naturally — appositives ("One of them, [NPC], turns to you…", "An elderly busker, [NPC], plays…") or as the subject ("[NPC] is surrounded by [FOES]"). The tokens still drive generation; only the phrasing changed. Also fixed `A [FACTION] is attacking` → `[FACTION] are attacking` (faction names are plural).
- **`Gain a [SIDE QUEST]` produced "Gain a a new Side Quest"** — the replacement value carried its own article. Values are now bare noun phrases and the article comes from the sentence.
- **Side Quest text never resolved its tokens at all**, so quest goals, prompts and reward descriptions showed raw `[NPC]`, `[FACTION]`, `[QUANTITY]`, `[CHEMS]` to the player. `generateSideQuest` now strips them at generation, so the store, the Journal and the Story export are all clean. The source tables keep their book tokens.

Covered by the audit harness (`src/__audit.ts`): every encounter and Combat State rendered against vowel- and consonant-initial names and foes, asserting no leftover brackets, no "Npc", no mis-agreeing article, no doubled article and no name spliced in front of a common noun; plus 4,000 generated Side Quests checked for raw tokens.

---

## The Director: Play Without Reading Anything — ✅ DONE

Player feedback, after three earlier onboarding passes: *"I still don't know how to start playing, sustaining play and ending the game well. Need to be idiot proof… someone too lazy to read the manual. Just directly play straight from the app."*

Every earlier attempt added **text explaining the rules** (the Start Here chapter, the Round 1 briefing, "Where you stand", the per-screen hints). That was the wrong shape: more reading for someone who does not want to read. This pass makes the app **drive**.

- **`utils/director.ts`** — a pure `nextStep(state)` that works out the single best next move and says it as an imperative with half a sentence of why: *"Travel to Square 12 — you have never been there. Costs 1 Supply (you have 2)."* It handles every situation: travel targets (Blocker first, then Side Quests, then unexplored, then toward the Blocker), the danger verdict, which Action matters most right now (hurt → Rest, injured → Patch Up, at the Blocker → Clear it, XP → Level Up, low Supplies → Find Supplies, NPC present → Meet, then Scavenge/Trade/Explore), ending the Round, and both endings — it goes terminal on a completed Main Quest and on 0 HP, where the Death panel owns the screen.
- **`components/NextStep.tsx`** — the loudest element on the Round tab, mounted above every stage and in the combat takeover. Tapping it **performs** the move; it does not explain it. Combat and death render it non-actionable, since those screens own the tap.
- **`actionsThisRound`** (store) — the Director would otherwise recommend the same Action forever. Actions are recorded as taken and cleared by `completeRound`, so it always makes progress and ends at "Done here — write the Round up".
- **`utils/quickStart.ts`** — **"Play now — roll everything for me"** on the creation screen rolls all seven stages (Vault, S.P.E.C.I.A.L. 4+12, G.O.A.T. + INT ranks with 2 Tags, HP = 5+END, Luck = ⌈LCK/2⌉, skill equipment + 2 Supplies, description, Main Quest + Blocker Location) and drops you into Round 1. It also switches the first-visit tutorial off — that pop-up is a wall of text landing on top of the answer.
- **"Choose a Perk for me"** in `LevelUpModal` — Level Up was a hard stop: forty Perks to read. It now picks an available Perk and resolves its pay-off the way a thoughtful player would (highest attribute, highest untagged skill, highest skills under rank 6).
- Screen hints now **start collapsed** (`expandedHints`, renamed from `collapsedHints`) — the Director carries the instruction, so the hints are reference you open when you want them.

Verified by a "too lazy to read" harness (`lazy.mjs`): start from an empty save, press **only** the recommended button, and take the obvious follow-through affordance. It plays **14+ Rounds unaided** — reaching Level 5 with 3 Side Quests and 2 NPCs met, travelling, fighting, looting, levelling, journalling and dying correctly — with 0 findings. Quick-start output is asserted rules-legal (SPECIAL sums 40, exactly 2 Tags, no skill over rank 5, HP = 5+END, Luck = ⌈LCK/2⌉, AP 0 capped by AGI, 2 Supplies, Level 1). Full regression re-run: static 0, hints 0, perks/endings 0, creation gates OK, persistence OK, 200 clicks with 0 hard failures, lint unchanged (21).

---

## Play Bots — Bots That Play the App Through Its Real Screens — ✅ DONE

Installed `arti47/play-bots` and ported it to this game. The bots open the built app in Chromium, play it the way a person does, and referee the rules against the rulebook — so a bad run fails CI instead of reaching the table.

**Install** (`app/`, which is where `package.json` lives)
- `play-bots` pinned in `devDependencies`, plus `playwright-core`; scripts `bots`, `bots:quick`, `build:bots`.
- `bots/adapters/wasteland-wanderer/` (adapter, flows, referee), `.claude/agents/solo-rpg-playtester.md`, `.claude/skills/play-bots/`.
- The app ships based at `/fallout-solo/`, but the bots serve a folder at its root, so `build:bots` makes a root-based build in `dist-bots/` (gitignored) and the `bots` scripts run it first.
- `app/package.json` is `"type": "module"` while adapters are CommonJS, so `bots/adapters/wasteland-wanderer/package.json` scopes that one folder back to `"type": "commonjs"`.

**The port**
- **Solo only.** This is a solo RPG: one mode, one seat, no GM, no `network(mode)` — the phone-each machinery does not apply.
- **Tags** (`data-bot`, invisible, changing nothing a player sees): the Layout header carries every number the referee needs (HP/max/Rads, AP, LP, Supplies, Caps, Level, XP, Round, Day, stage, square, danger, combat) because it is the one element on screen for the whole game; plus the quick-start, the Director button, the travel grid, the danger verdict, the Action list, the skill-test roll and its result, combat (foes with Threat, modes, dice, Endure, complications, the summary), Level Up's auto-pick and the Death panel.
- **Flows** drive the app through the **Director** — the same one control a person presses — so every beat exercises the Director as well as the screens behind it. Combat, death and Level Up each have their own handling.
- **Referee** (`referee.js`) re-derives each test from Chapter 4, never from `skillTest.ts`: TN = Attribute + Skill Rank, a die at/under TN is a Success, a Critical (Natural 1, or at/under Rank on a Tagged skill) is worth two, a Natural 20 always Complicates, pass when Successes ≥ Difficulty, and Trying your Luck rolls against the Luck Attribute. It also checks the vitals invariants and the travel cost.

**Two real bugs the bots found, both fixed**
- **The Difficulty moved after the dice landed.** `Trade` calls `markTraded()` (and `Scavenge` `markScavenged()`) inside `applyOutcome`, which adds a "+1 already done this Round" auto-modifier the instant the roll resolves. The result panel then showed a Difficulty the test was never rolled against, and `rerollWorstDie` re-judged pass/fail against that wrong number — so an AP re-roll could flip a pass into a fail. `ActionResolver` now freezes `rolledDifficulty` at the moment of the roll and uses it for everything afterwards. *(Found on the very first bot run.)*
- **Radiation could make death unrecoverable.** `updateRads` floors effective max HP at 1 and the header displays that floor, but `updateHp` used the raw `maxHp - rads`. Once Rads reached max HP the effective maximum went to 0 or below, so every heal clamped back to 0: "Live On" did nothing and the Death panel returned for ever — an unwinnable soft-lock. `updateHp` and `consumeItem` now use the same floor.

Both fixes verified directly (Live On restores HP with Rads 12 vs max HP 8; a Trade rolled at Difficulty 2 still reports 2).

**Running them**
```
npm run bots:quick      # one short session, fixed seeds — the CI gate
npm run bots            # full campaigns, fresh seeds
npx play-bots run --base <n>    # replay a run exactly
```
A run fails on a JS error, a stall (the game needed a control the screen did not offer), a `rules` disagreement with the referee, or a broken invariant. Report: `app/bots/reports/latest/index.html`.

Settled at 11 consecutive clean campaigns (85 actions each) plus the quick gate. Three findings during the port turned out to be the bots' own strategy, not app faults, and were fixed in the adapter rather than the app: fights with spawning foes outlasting the bot (it now tries Retreat, De-escalate and Slaughter in turn, repeatedly), and "Live On" restoring a single HP so the next blow re-kills you — the bots now take a Miraculous Escape after the third knockdown instead of looping. That last one is worth a design thought: living on at 1 HP mid-fight is nearly always immediately fatal.

---

## UX Bots — Is The App Easy To Use? — ✅ DONE

Upgraded play-bots to **v1.3.1** and turned on its UX bots. The scripted bots check the *rules*; the
UX bots check whether **a person** gets through. Twenty-one personas (a total newbie, an impatient
tapper, a child, a rules veteran, 200% text, a screen-reader user, colour-blind, a dim room,
one-handed, a small phone, a tablet, a bad network…) play the adapter's tasks through the real
screen, tapping controls **by their visible label**, and every tap is checked for dead ends, a
result with only ✕, missing feedback, unnamed controls, jargon, reading level, tap-target size,
thumb reach, contrast, cut-off labels, dead taps, rage taps, wandering and accessibility (axe).

**Upgrading**
- `npx --yes github:arti47/play-bots#v1.3.1 init --update && npm install`. Note: a plain
  `npm install` keeps the lockfile's old resolved commit, so the pin moved to v1.3.1 while the CLI
  still ran 1.0.0 — `rm -rf node_modules/play-bots && npm install 'github:arti47/play-bots#v1.3.1'`
  fixes it. Always check `npx play-bots version` after an update.
- The update adds the `bots:ux` / `bots:ux:all` scripts, `.claude/agents/ux-stranger.md` and a
  refreshed `.claude/skills/play-bots/SKILL.md`. It never touches the adapter.
- The generated scripts do **not** build first, but this adapter serves `dist-bots`, so both were
  changed to `npm run build:bots && play-bots ux …`.
- There is no `node_modules/play-bots/CLAUDE.md` in v1.3.1 (no §0b). The reference is
  `node_modules/play-bots/README.md`, "UX bots", plus `lib/ux.js` and `core/ux/*`.

**The `ux` block** (`bots/adapters/wasteland-wanderer/ux.js`)
- `firstLaunch: true` — every task starts on a fresh device with empty storage, so the app opens on
  Vault-Tec Registration exactly as it does for someone who just installed it.
- **7 tasks**, each with a newcomer's budget (personas scale them): `start-playing`, `first-step`,
  `first-action`, `finish-round`, `check-yourself`, `look-up-rule`, `end-story`.
- The tasks play through the **Director**, the way a person is meant to: its label changes with the
  game state, so it is tapped by its tag with a human name for the report; everything else goes by
  visible label.
- **24 jargon words** with plain wording (HP, AP, LP, TN, Rads, 2d20, Difficulty, Complication,
  Threat, Perk, Tag, Oppose, Endure, Blocker, Dweller, Caps, Supplies, Oracle, Muse…).
- Selectors: `explained` (the collapsible "What to do here" panel), `result`, `nav`, `help` (that
  panel's toggle plus the Codex tab), `dialog` (`.fixed.inset-0` — every modal in the app),
  `screen` (`main`). A `route` function names each screen, splitting the Round tab into its four
  stages plus Combat, because those are four different screens to a player.
- `level` maps the persona's experience onto the app's own hand-holding (`hintsEnabled` /
  `tutorialEnabled` in the persisted store), `undo` tries to take back travelling to the wrong
  square, `update` checks the service worker offers a new build rather than swapping it underneath,
  and `quiz` asks the AI stranger what the app taught it.

**Running them**
```
npm run bots:ux         # quick personas: newbie, impatient, rules veteran, large text
npm run bots:ux:all     # all 21 personas
npx play-bots ux replay <run-id> --video --shrink
```
Report: `app/bots/reports/ux/index.html` (gitignored). Exit 1 on any fail finding.

**First run: ease 69/100, 141 fails. After the fixes below: ease 95/100 across all 21 personas
(147 runs), 1 fail → 0.**

**What the UX bots found, and what was done** — every one of these was a real defect, fixed:
- **Two of the three floating buttons had no accessible name** (`SkillTestModal`, `OracleWidget`;
  only `MuseWidget` had one). Icon-only, so a screen reader said "button, button" — an `unlabelled`
  fail *plus* an axe `button-name` serious fail on all seven screens at once, which alone was about
  95 of the 141 fails. Also nameless: the Level Up ✕ and Stage 1's reroll-NPC dice.
- **The Victory card covered a live `ENDURE!` button.** `finishCombat` set `endState` without
  clearing `pendingDamage` / `pendingComplication`. All three overlays are `z-50` siblings, so when
  a fight ended while an Endure prompt was pending the summary painted on top of a still-mounted,
  still-focusable ENDURE!. A finger pressing it hit the summary; a screen reader still read it out.
  Reported as `blocked: Wanted to tap "ENDURE!", but "VICTORY … Continue" is on top of it`.
  *The scripted bots cannot see this class of bug: `Screen.tap` calls `e.click()` in the page, which
  ignores overlays, while the UX bots tap real coordinates.* **When a scripted bot and a UX bot
  disagree about whether a control is pressable, the UX bot is right.**
- **The 550 ms dice-reveal frame had no controls at all** (`showVerdict` is behind a timeout), so the
  screen was briefly a dead end with nothing to press or read. Now offers **Skip the dice** — a real
  way on, which is also what the impatient persona was jabbing at. (A *disabled* button does not
  count: the checker excludes disabled controls, correctly — it is not a way forward for anyone.)
- **Creation scrolled sideways at 200% text** (`scrollWidth` 513 vs 390; fine at 100%): two
  fixed-width button rows. Now `flex-wrap`. It also had **no `<main>` landmark and no `<h1>`**,
  because it renders outside `Layout`.
- **The first dialog had no dialog semantics** — `GlobalModal` now has `role="dialog"`, `aria-modal`
  and `aria-labelledby`, so its text is no longer stranded outside every landmark. `showAlert` also
  takes an optional `okLabel` for a dialog that wants to name its own way on. The quick-start alert
  deliberately does **not** use it: it keeps "OK", by the owner's decision, because it is an
  acknowledgement rather than a step. The resulting `dead-end` finding is accepted with that reason.
- **Tap targets under a fingertip**: the Stats HP/AP/Luck steppers (22×32 — two 44px buttons plus the
  reading do not fit in a quarter of a phone, so the vitals now go two-up on a phone and four-up from
  `sm`), EQUIP/USE (63×26), NEW SIDE QUEST / NEW NPC (162×30), the Perk filter chips, the
  danger-verdict toggle (72×25 — the control that decides whether you walk into a fight) and the
  side-quest Complete (90×26).
- **Stats skipped a heading level** (h1 → h3; it was the only tab with no `h2`), and the
  **Epilogue's "Part n of 4" labels were below the contrast floor** at `opacity-50`.
- **The app would not load at all on a slow connection.** One 2.46 MB JS chunk — every `build:bots`
  had been warning about it. The `bad-network` persona (60 kB/s, 400 ms latency) crashed the
  21-persona run outright with a 30 s navigation timeout, 136 runs in, before any report was written.
  The 3D dice (`three` + `fiber` + `cannon` + `drei`) are only on screen while a roll animates, so
  they are now behind `React.lazy` in `LazyDiceRoller`: **initial payload 2.46 MB → 974 kB**
  (gzip 702 → 314 kB), with the dice chunk fetched on the first roll and then cached by the service
  worker. That persona now plays all seven tasks at ease 94.

**Judgement calls recorded in `ux.accept`, not silenced** — each with its reason in the adapter:
`no-primary` / `choice-overload` on the menu screens (Creation, Codex, Data, Action, Combat, Level
Up — picking from a list *is* the game there, and where one move is best the Director already names
it in a button twice the size); `out-of-thumb` on Round (the Director sits below the Round header so
you can always see which Round and square you are on); `lost-place` after a reload (the dialog
closes, the store persists, the Director re-reads the state); `no-undo` (nothing in this game can be
undone by design, and a confirmation step would undo the one-tap flow the Director exists for); and
`no-update-prompt`, which is **not an app fault** — a service worker's own update fetch bypasses
Playwright page routes, so the bumped `sw.js` is never served and nothing installs. Verified by
counting requests: the server saw the update fetch while the route did not.

**The Action stage's modifier lists are collapsed too**, for the same reason as the Combat State
card: with a long list, "Roll 2d20" sat about 1340px down. Perks, auto-detected modifiers and the
toggles now fold behind one line that says how many could apply and reminds you the Difficulty
already counts them. That brings the roll button to about y=1000 — within one short scroll of an
844px screen rather than a long hunt, which is as far as it goes without taking the Director button
or the solutions out of the panel.

**107 `jargon` warnings are left standing on purpose.** HP, AP, TN, Threat, Rads and Perk are the
game's vocabulary, and the Codex and the per-screen panel explain them. Accepting it would throw
away the one signal that would show the app getting *more* jargon-heavy. Note that the panel is
collapsed by default, so only its one-line summary counts as explanation on screen.

**What the other 17 personas added** (the quick four cannot see these)
- **Nothing to tap in combat**, hit by 7 personas (child, cautious, screen-reader, one-handed,
  tablet, low-light, bad-network). The cause was **the Combat State card**: some states carry a
  paragraph of rulebook prose (Radiation runs six lines), and on a 390px phone that pushed the foe
  list and every action button below the fold. The checker counts only controls actually on screen,
  so what a player saw was the Director saying "tap a foe to attack it", a block of radiation text,
  and nothing to press but the tab bar. Scrolling would have found the buttons; nothing said so.
  The state's wording is reference, not instruction, so it is **collapsed to its name** with the
  full text one tap away — the same treatment the per-screen hint gets.
  *Worth recording how this went wrong:* the first fix (commit `80b2f7c`) blamed the foes' turn,
  inferred from a disabled foe and the `phase === 'choose'` gate in the source. It changed nothing —
  same finding, same screenshot, 6 personas. **Read which controls are on screen before theorising
  about why there are none.** The enemy-turn panel that fix added is kept because that beat really
  did show nothing and say nothing, but it was not this bug.
- **The foes' beat said nothing.** `concludePlayerTurn` resolved the foes in a bare `setTimeout`,
  so for ~1 s the screen gave no sign it was busy. The pacing timer is now held in a ref and the
  beat says whose turn it is, with **"Let them have it"** to resolve it at once. A person never has
  to press it — it still resolves on its own — so the bots wait rather than spend a tap.
- **Not an app fault:** the personas that reload mid-task (`parent-child`, `chaos`) land on a blank
  "not found". That is play-bots' own static server, which answers any unknown path with a literal
  404; the app ships the GitHub Pages SPA fallback (`public/404.html`) and it is in the build the
  bots run. The first attempt accepted `dead-end` on `^Round$`, which only covered the route that
  persona happened to reload on — `chaos` then hit the same thing on `/creation`. Widening the
  accept would have masked real dead ends on real screens, so **`ux.route` now recognises the page
  (no `#root` element means it is not this app) and names it `server 404 (not the app)`**, and the
  accept matches only that.
- **A long result panel hid its own way on.** The `chaos` persona rotates the phone; in landscape
  (390px tall) a wordy outcome pushed **Acknowledge** below the fold, leaving nothing tappable in
  view. The manifest declares `orientation: portrait` so the installed app never rotates, but a
  browser tab can, and a long enough outcome does the same in portrait. The acknowledge button is
  now `sticky bottom-0` inside the result panel, so the way on is always in view.

**Two bot-side changes worth knowing about**
- Relabelling the alert to "Start playing" broke the adapter's own `firstRun()`, which tapped "OK":
  every task stalled on its first tap. Obvious instantly (28 runs went `✗`) and fixed in the adapter —
  a reminder that the tasks tap by visible label, so renaming a control is an adapter change too.
- Naming the FABs made them count as page actions competing with the Director for "which action is
  this screen asking for". They are identical on every screen and never the next move, so they now
  carry `data-ux="chrome"` and the adapter's `nav` selector includes it — the same treatment the
  bottom tab bar already got.
- Task budgets are sized for a route that **contains a fight** (travel + encounter + ~15-20 taps of
  combat + two or three Actions with rolls + the journal), not the quiet path they were first
  written for. A slow screen still trips them; ordinary play does not.
- `finish-round` no longer asserts "Round 2 appeared". A Round has no fixed length: one run played a
  fight, a Level Up, three Actions and a second fight in 30 taps and was still in Round 1 because
  foes kept arriving. It now asserts the Director's actual promise — press it and there is always a
  next move — which is the thing worth testing.

**Adapter mistakes fixed during the port** (bot, not app)
- Driving combat through `page.evaluate` clicks bypassed the UX instrumentation entirely — nothing
  was measured and the helper could not act, so it absorbed 157 Endure prompts in a row. Combat is
  now played through `u.tap` like everything else.
- A hand-written overlay priority list was wrong. The spotlight panels are `z-50` siblings, so the
  bot now takes the **last one in document order** — the one actually painted on top. That change is
  what surfaced the bug above.
- The impatient persona double-taps, which re-collapses the "End your story" disclosure; the task
  reopens it rather than stalling.

**Rules coverage and mutants** (the two checks v1.3.1 added, now satisfied — `doctor` is all green)
- `rules.js` is the **rules inventory**: 41 rules written from the rulebook, not from the referee.
  It started at 18 `checked`, 7 `manual` (the book leaves them to the player, or they are flavour)
  and 16 `gap`, each gap saying what was missing; it now stands at **34 `checked`, 7 `manual`, 0
  `gap`**, closed over the four passes written up below. Every referee check reports through
  `ctx.verify(bot, ruleId, …)`, so a run says **"34 of 41 rules checked (83%)"** instead of just
  "clean", and names any checked rule that never fired — a rule nothing exercised is not evidence.
- `mutants.js` plants bugs in the bundle *as it is served* (the files on disk are untouched) and
  `npx play-bots mutate` proves the referee catches each. It began with four — successes not
  counted, a Critical worth one instead of two, an off-by-one on the pass comparison, a max-HP
  reading that ignores Rads — and now holds **13, each on its own rule, 13/13 caught**.
- The mutants patch minified output, so a `find` has to match what the minifier emits. **This bit
  once already**: `difficulty-moves-after-the-roll` was pinned to the local `$e`, an unrelated
  `CombatView` edit shifted it to `Qe`, and the mutant silently stopped testing anything until the
  next run reported it stale. Wherever an anchor exists that minification KEEPS — a string literal
  like `"data-bot-hpmax"`, or a property name in an object literal like `baseDifficulty:` — pin
  that and **prefix** the value (`"x":` → `"x":1+`) instead of naming the mangled local after it.
  Nine of the thirteen are anchored that way now, and two better still — `attribute))if((` and
  `indexOf(Math.max(` are made entirely of source property names and syntax, with no mangled
  local in them at all.
- The two that break arithmetic inside `runSkillTest` have no literal near them, so they still pin
  mangled names and will go stale when a build reassigns those. `mutate` reports a stale mutant as
  a failure rather than a pass, which is the point: re-read the bundle and re-pin it, never delete
  it. A stale mutant is a check that has quietly stopped checking.
- Only rules a short run reliably reaches are planted. Breaking the Natural-20 Complication, the AP
  cap or the no-Supplies travel cost would be "missed" for want of ever being tried, which reads as
  a weak check when it is really an unexercised one. Those stay described in `rules.js` instead.
- A quick run now covers all 34 checked rules, because `finish` seeds the three branches the dice
  almost never deal (see the fourth pass below). A full campaign covers the same set, minus whatever
  its own seed never reached.

**Closing the gaps — first pass (18 → 22 checked, 0 unexercised)**
Four rules needed no app change at all: the data was already tagged and nobody had written the
check. `test.difficulty-frozen` (read the Difficulty the roll button offers, compare it with the
one the result reports — the exact bug the bots found on day one, previously guarded only by a
mutant), `round.stages`, `round.travel-adjacent` (squares already carry `data-bot-adjacent`) and
`combat.oppose`.

Two things worth remembering from doing it:
- **`combat.oppose` needed one tag after all.** The Difficulty a bot can see is the final one,
  after target buffs and Perks, so the first attempt stood down whenever the Dweller had any Perk —
  and a campaign that levelled up before its first fight never exercised the rule at all (0 hits
  while reporting "checked"). `CombatView` now also exposes `data-bot-basediff`, the Threat-derived
  Difficulty before buffs and Perks, so the book's rule (pg.98) can be checked exactly: 29 hits.
  **A check that stands down on a condition it cannot observe is not a check.**
- **`round.stages` was written too strictly and failed a clean run.** It assumed a four-step cycle,
  but the book's own flowchart (pg.120) branches at the Encounter: "ARE YOU IN DANGER?" sends you
  to RESOLVE DANGER ACTIONS and from there **straight to JOURNAL**. So `encounter → journal` is the
  danger branch, not a skipped stage. The check now encodes the branch. *The referee is written
  from the book, so when it disagrees with the app, re-read the book before believing the referee.*

Mutants for both new rules (`oppose-ignores-threat`, `difficulty-moves-after-the-roll`): **6/6
caught**, each on its own rule.

**Second pass (22 → 27 checked, still 0 unexercised)** — five more rules, one tag each:
`create.special` and `create.luck-points` (the S.P.E.C.I.A.L. block on the sheet now carries
`data-bot="special"`), `round.one-action` (the header carries `data-bot-actions`), `combat.threat`
and `combat.loot` (the end-of-fight summary carries `data-bot-defeated` / `data-bot-spoils`).

Three of the five were written wrong first, and in every case **the app was right and the referee
was wrong**:
- **`combat.threat`** began as "a foe is Defeated when its Threat reaches 0". That rule is not in
  the book. Page 293 says a *successful Oppose* Defeats the Foe — and two Foe Special Abilities
  legitimately override even that: **Extremely Tough** ("the first time a Behemoth is Defeated, it
  takes an Action instead") and **Meat Shield** (a lower-Threat Raider dies in the Boss's place).
  The check now asks that *somebody* left the board, or that the target is marked as having
  shrugged it off.
- **`combat.loot`** compared loot *items* against foes Defeated. One loot roll yields several
  items, and a Behemoth's "Shopping Cart" rolls loot twice. That arm is gone; what remains — loot
  only comes from a Defeated Foe — is sound.
- **`health.survive`** (an older rule) started failing once the bots fought differently. It
  demanded HP above 0 after any survival, but the Miraculous Escape table's 19-20 result,
  "This Is It…", *ends the story* — 0 HP is correct there, and the panel offers the Epilogue rather
  than "Wake Up…". The check now applies only when the Dweller actually lived.

Two bot faults found on the way: the bots tapped foes **by name**, and a name lookup takes the last
match, so with two Scavvers on the board they attacked a different foe than the one they had
reasoned about; and `round.one-action` read only the app's own list, so an app that *forgot* to
record an Action would have passed — the bots now keep their own per-Round count as well.

**The quick profile was too short to be a gate.** At 16 beats it never reached a fight, so every
combat rule sat unexercised and every combat mutant came back "missed" meaning *never tried*. It is
now 36 beats (~80 s) and exercises all 27 checked rules. It still cannot win an Oppose on its fixed
seed — the one fight is a lone Deathclaw — so `combat.threat` and `combat.loot` have **no mutant**;
deepening the profile, running two sessions and making the bots attack the weakest foe first all
failed to change it. `npm run bots` exercises them (12 and 6 hits). *No mutant is better than one
that reports a weak check when the truth is an unreached code path.*

**Two leftovers cleared afterwards**
- **Creation skipped a heading level.** The page is an `h1` and all seven Stage components went
  straight to `h3`. Now `h2`, so the UX bots' accessibility findings are **zero** (they were 7).
  These were missed the first time because they live in `pages/creation/`, away from the tab that
  was being fixed.
- **The end-of-fight summary read refs during render** (`startHp.current`, `startInjuries.current`,
  `spoils.current`, plus a live `useGameState.getState()`). Benign in practice — the panel only
  renders once `endState` is set — but a ref read does not trigger a re-render, so the tally could
  go stale. All four are resolved once in `finishCombat` and carried in `endState` now.
  **Lint: 21 → 14 problems**, below where this session started.

What is left in the lint baseline is noise, and was checked rather than assumed: the two
`Math.random` "during render" errors are false positives (`RoundTab`'s is inside a `useEffect`, with
a comment saying why; `LevelUpModal`'s is a click handler), and the rest are six `any`, one unused
assignment, one `exhaustive-deps` warning and two deliberate `setState`-in-effect calls for the
dice pacing.

**Third pass (27 → 30 checked, none idle) — and it found a real bug**
- **Reaching 0 HP outside combat Suffered no Injury.** Combat damage goes through
  `applyDamageToPlayer`, which rolls one; travel damage (−2 HP for no Supplies), consequence
  damage and the Explore mishap all called `updateHp(-n)` raw and skipped it. The book does not
  limit Injuries to combat: *"When your character Suffers enough Damage to be reduced to 0 HP, they
  will also Suffer an Injury"* (pg.227). All three now go through a shared `sufferDamage()`.
- `create.skills`, `health.injury` and `round.irradiated` are checked (the sheet carries
  `data-bot="skills"` and `data-bot="perks"`, and the header carries `data-bot-injuries` and
  `data-bot-irradiated`).
- **My first `health.injury` check measured nothing** and fired seven false failures: it compared
  Injury counts either side of the Death panel, but the Injury is Suffered when the damage lands,
  *before* the panel appears. It now baselines against the last reading taken while the Dweller was
  still standing. *Check that a window actually contains the event before trusting what it says.*
- The Injury count had to move into the **header**: the first version read the character sheet,
  which the Death panel covers, so the rule sat permanently unexercised.

**A mutant that could not possibly bite.** `no-injury-at-zero-hp` first shifted the header's count
(`"data-bot-injuries":-1+`) and was reported MISSED — rightly. The check compares the Injury count
before and after going down, and a constant offset moves **both** readings equally, so the
difference it measures is unchanged. **A relative check cannot be broken by an offset; the mutant
has to break the behaviour the check measures.** Re-aimed at `addInjury` in the store, so the
Injury is dropped on the floor rather than recorded, it is caught.

**The two open design questions, settled**
- **"Live on" at 1 HP is correct — no rules change.** The book restores nothing at all on surviving
  an Injury (pg.227), so 1 HP is already generous. The real fault was guidance: at 1 HP mid-fight
  the Director still said "Tap a foe to attack it". It now says **"One more hit will drop you — get
  out"** once HP is within a quarter of the maximum, naming Retreat and Talk Down, which both end
  a fight and both count as winning it.
- **Jargon is accepted, after a fix was tried and measured.** Opening the per-screen "What to do
  here" panel on first visit was implemented on the theory it would explain the words. It did not:
  the count went **99 → 101**, because those panels say what to DO, not what words mean — and at
  200% text the expanded panel pushed every control on the Data tab below the fold, a fresh
  `dead-end` fail of the same kind already fixed twice. Reverted, and `jargon` is accepted in
  `ux.accept` with that measurement recorded. **Ease is now 100/100 with 4 warnings.**

**Fourth pass (30 → 34 checked, 0 gaps, nothing idle)**
The last four gaps are closed, and each needed the app to show something it had been keeping to
itself:
- **`test.ap-reroll`** — the re-roll button is tagged in both the Round and combat paths, and the
  result carries `data-bot-wasrolls`, so the check is exact: one die changed, it was the worst one,
  and the AP moved by one. The AP had to be checked as **bounds**, not `-1`: the Round path grants
  earned AP immediately and combat grants it on Continue, so the reading either side of a re-roll
  legitimately differs by more than the cost.
- **`health.endure`** — the Endure test resolved into the combat log, so **the player could not see
  its dice either**. It now renders a result panel like every other test.
- **`growth.perk`** — the picker tags each row with the Requirement it displays and whether it is
  offered, and the check proves the app enforces what it tells the player. No referee copy of the
  Perk table: the book's list OCRs inconsistently in `Data/7.md` (`AGL` for `AGI`, `LUC` for `LCK`,
  only 31 of 41 entries parse), so a transcription would be LESS reliable than the app it checks,
  and reading `perks.ts` would make the check circular.
- **`quest.blocker`** — `rollClearBlocker` now returns its `die` and `total`, and the referee holds
  its own copy of the 11-band CLEAR BLOCKER table from the book (the `fi` ligature has to be
  normalised to get "Sacrifice" out of the PDF text).

**Rules the dice almost never deal: seeded scenarios.** Three rules came back "checked but not
exercised" on run after run — `round.irradiated` needs a Safe Action on a square carrying the
Irradiated Truth, `quest.blocker` needs the Dweller standing on the Blocker Location, and
`health.injury` / `health.survive` need the Dweller to actually go down. **Five consecutive
campaigns played the first two zero times.** A check that never runs is no better than a gap, so
`finish` now seeds the save and plays those branches on purpose (`scenarios` in `flows.js`). Three
rules about it:
- It runs **last**, after organic play, so it cannot colour the campaign's own coverage or findings.
- Each patch writes only state the game itself could have produced — Truths are rolled per square, a
  Dweller walks to the Blocker, a rested Dweller is at full HP. The "Unknown Location" quest has no
  Blocker Location at all, and the seed resolves it the way the book does (replace the Blocker with
  a fresh roll, then generate a Location, pg.149) rather than inventing a state the app cannot hold.
- The brink scenario does not fake a wound: it sets 1 HP and no Supplies and lets **the app** deal
  the damage, because travelling without Supplies costs 2 HP. That is the same non-combat path whose
  missing Injury was a real bug earlier this session.
- The save is restored by navigating to the **entry**, not by reloading: the harness' static server
  answers a deep SPA path like `/round` with a literal 404 and never serves the app's own
  `404.html` fallback.

**`initScript` runs on every navigation, not once.** The adapter cleared `localStorage` there to
make each run reproducible from its seed. The first scenario therefore wiped the save it had just
written, and reported "the save did not restore" — correctly, and for a reason that had nothing to
do with the scenario. It now clears only on the first page load, guarded by a `sessionStorage` flag;
the browser context is fresh per run, so the flag is too. **A setup hook that is re-injected is not
a setup hook.**

**The Clear Blocker roll was invisible — to the bots and to the player.** The branch was being
reached and still never checked. At Level 1–2 a d20 + Level almost always lands in 1–20, which is
"New Blocker", and that path showed an alert and set no outcome card — so the roll it was based on
appeared nowhere. Both paths now record the roll, the alert names the numbers, and the outcome card
shows them. *A branch reached is not a branch observed.*

**A stale cache that failed a correct app.** `growth.perk` reported "Adrenaline Rush is offered as
takeable, but its own stated Requirement is not met (STR 7 < 8)". The app was right. The referee
read the sheet's S.P.E.C.I.A.L. **once, at setup** — the Perk picker covers the character sheet, so
it cannot be read while the picker is open — and a Perk pay-off can raise an Attribute, so by the
time a later Level Up came round the cached reading was a campaign out of date. The picker now tags
each row with the attributes and Level **that very decision was made against**, so there is nothing
to go stale and no second read. **Tag the inputs to a decision, not just its output.**

**Two checks that were wrong about the book.** A random-seed campaign failed twice, and both were
the referee's fault:
- `combat.oppose` said flatly that "buffs can only raise an Oppose Difficulty". They do, but the
  book lowers Difficulties in plenty of other named ways — the Finesse (pg.154) and Awareness Perks,
  the Armor Piercing and Shredding weapon mods (pg.168), the Moment of Silence Combat State.
- `health.endure` said the Difficulty must equal the Damage Suffered. The Damage is where it
  *starts*: Dodger (pg.154), Moving Target and the Padded / Rubber lined / Asbestos lining / Hazard
  coating armour mods each take a point off.

The app models `Awareness`, `Animal Friend`, `Moving Target` and Moment of Silence, so the first
Dweller to roll up Awareness failed a correct app. The fix is not to loosen the checks: the app now
**names every −1 it applied** in `data-bot-diffmods`, and each check allows the Difficulty to drop
one point per named modifier and not a point further — an unexplained drop is still a bug. Replaying
the same seed (`--base 725972437`) gives the same 139 actions, FAIL → clean.

**A 19th real bug: Life Giver handed out HP the Dweller could not hold.** A random-seed campaign
flagged `HP 4 is above the maximum 1` six times, right after a Level Up. `addPerk` applied Life
Giver's +3 as `hp: state.hp + bonusMaxHp` — unclamped, and blind to Rads. Every other writer of
`hp` in the store clamps to `Math.max(1, maxHp - rads)`; this one did not. Once Rads meet or exceed
max HP that maximum is floored at 1, so a Dweller on 1 HP out of 1 took the full +3 and ended on
**4 HP out of 1**. Now clamped like the rest.

Worth noting how long that took to find: the invariant said only *"HP 4 is above the maximum 1"*,
which sent me through every writer of `hp` and `maxHp` in the store before the arithmetic (1 + 3 = 4,
maximum floored at 1) gave it away. The message now names the maximum's two ingredients and the
Level and Round — **an invariant that reports a violation without its inputs makes you re-derive
the state it already had.**

**Four more mutants (9 → 13).** `test.ap-reroll` re-rolls the best die instead of the worst,
`growth.perk` treats every attribute Requirement as met while the row still displays it,
`health.endure` misreports the Damage, and `quest.blocker` misreports the d20. Two of them are
anchored on `indexOf(Math.max(` and `attribute))if((` — made entirely of source property names and
syntax, with no mangled local in them at all, which is the sturdiest anchor yet found.
The Endure mutant shifts the Damage **down**, not up: the Difficulty is allowed to sit below the
Damage when a modifier is named, so an upward shift would be masked whenever the Dweller happens to
own Moving Target. *Check which way a mutant has to push before trusting that it bites.*

**The 3-persona run is not the UX suite.** `npm run bots:ux` (impatient, rules-veteran, large-text)
came back ease 100, 0 fail, 4 warn — and the 21-persona `bots:ux:all` then found **two fails and a
broken budget** in the same build. Run the full set before believing a UX result:
- **A serious contrast failure on the Settle Down screen.** `AnswerBox`'s unanswered placeholder was
  `text-[#14FF00]/40` on its own `bg-[#051a05]`, which is **3.1:1** — under the 4.5:1 the 14px text
  needs. At `/70` it is about 7:1 and still plainly dimmer than an answered prompt's white.
  Only the `newbie` persona visits that screen with an empty prompt, so three personas never saw it.
- **Combat's solution chips were 164×31**, under a fingertip. The earlier tap-target pass fixed six
  sets but missed these, because they only render for the non-attack modes (Retreat, De-escalate,
  Outwit) and the 3-persona run never opened one.
- **A budget that measured the persona, not the app.** `end-story` broke at 30 taps against 18 — for
  the impatient persona alone, which double-taps every tap, so its physical count is roughly twice
  the logical one. Every other persona came in between 6 and 15. The budget is now 36, sized for the
  double-tapper and still tight enough to catch a flow that grows a step. *The same task read 7 taps
  in the 3-persona run only because the ending was not on offer on that seed's screen.*

```
npx play-bots doctor     # setup, rules inventory, mutants, UX tasks
npx play-bots mutate     # prove the referee catches planted bugs
npm run bots:ux:all      # all 21 personas - the 3-persona run misses real fails
```

---

## Play bots v1.7.0 — every check turned on — ✅ DONE

Upgraded from v1.3.1 to **v1.7.0** and switched on the checks it adds: the **rulebook** block
(dice fairness, worked examples from the book, random characters, data tables), the **ui** block
(a picture of every screen, in two themes, two sizes and four odd screens, compared against an
approved baseline), the **learning curve** (the newcomer plays each task three times), **keyboard**
and **voice** players, **interruptions** part-way through a task, and the **rulebook's own words**.

**Upgrading.** `npx --yes github:arti47/play-bots#v1.7.0 init --update && npm install`. The same
lockfile trap as last time: the pin moved to 1.7.0 while `node_modules` kept 1.3.1 —
`rm -rf node_modules/play-bots && npm install 'github:arti47/play-bots#v1.7.0'` fixes it, and
`npx play-bots --version` is the only thing worth believing. There is still no
`node_modules/play-bots/CLAUDE.md` (so no §6); the reference is `README.md` plus `lib/*.js` and
`core/ux/*`. Every `bots:*` script except `bots:trends` now runs `npm run build:bots` first,
because more than one check was read against a stale bundle before that was fixed.

**`rulebook.js` — the book's own maths, checked** (`bots/adapters/wasteland-wanderer/rulebook.js`)

The game has **two dice sources**, which is the whole shape of this file. The Round and combat
resolvers go through `runSkillTest` → `d20()`, which a queue can reach and which reports itself in
`[data-bot=roll-result]`. The Skill Test panel rolls **physical 3D dice** and counts its own
successes, so no queue can reach it. So `setDice` drives the first, and the `dice` fairness check
rolls the second and only counts faces.

- `setDice` queues d20 results through `window.__setNextDice`, added to `src/utils/skillTest.ts`.
- `dice`: one check, the physical d20's faces.
- `cases`: six worked examples from Chapter 4 — on the Target Number, one past it, a natural 1, a
  natural 20, both at once, and the Difficulty not moving.
- `random`: a legal Dweller, seven rules at a time (Supplies, level, AP, S.P.E.C.I.A.L., Luck,
  skills, quest).
- `data`: the Dweller's starting line read out of the built bundle. `data.file` resolves against
  `dist-bots` and takes **no wildcard**, so the hashed bundle name is resolved with `fs` at load.
- All 41 rules in `rules.js` now cite a page (`"Rulebook — Chapter 4, How to Play, p. 98"`). The
  coverage tool matches `/\b(p|pp|page)\.?\s*\d/i`, so the old `pg.98` style never counted.

**`ui.js` — a picture of every screen** (12 screens × dark/light × phone/desktop = 48)

First run, Round, Character sheet, Gear, Data and settings, Map, Journal, Codex, the Skill Test
panel, a roll before and after its result, and a fight. The rolls are driven through the same
helpers the rulebook checks use, so the same dice come up every run. Only `canvas` is masked: the
first attempt masked `.crt-overlay`, a full-screen scanline layer, and painted all 48 pictures
solid magenta — found only by looking at them.

**`ux` — repeatable tasks, and the book's words**

- The newcomer now plays each task **three times on the same device**, so the tasks had to work
  from a save as well as from a blank device: `firstRun` resumes instead of creating, and
  `build-your-own` starts over through the app's own HARD RESET.
- `terms`: fourteen of the book's words with the words it never uses for them (Target Number not
  "difficulty class", Complication not "fumble", Foe not "monster", Square not "tile"…). Each
  "not" was checked as a whole word across all seven chapters of `Data/*.md` and appears **zero**
  times, so none of them is a judgement call.

```
npm run bots:quick      # the CI gate
npm run bots:rules      # the book's maths
npm run bots:ui         # the pictures (then: npx play-bots ui --approve)
npm run bots:ux:all     # all 23 personas
npm run bots:trends     # what got worse
```

**What the bots found in the app, and what was done**

- **The 3D dice crashed cannon-es, one roll in about four.** `IcosahedronGeometry` is not indexed
  — three.js builds it from `PolyhedronGeometry`, which never calls `setIndex` — so
  `geo.index?.array || []` was always empty and every die's collision hull had 60 points and
  **zero faces**. cannon-es then threw `Cannot read properties of undefined (reading 'length')`
  out of `clipAgainstHull` the moment two dice touched, which could leave the Skill Test panel
  with neither a form nor a result, and showed up as a page error on whatever tab you were on.
  The corners are now folded together into the 12 the shape actually has and the 20 faces built
  from them. Measured: 20 rolls in a row, 20 completed, **0 page errors** (was 7 in 20).
  A six-second settle timeout stays as a guard.
- **The three floating tools vanished on a small phone and at large text**, with no other route
  to them, so the large-text and small-phone players stalled looking for "Make a Skill Test".
  They now dock into a strip inside the tab bar.
- **A dialog did not take focus**: 35 Tab presses to reach the OK button of the first dialog in
  the game. `useDialogFocus` moves focus in, cycles Tab inside, and hands it back on close.
  Plus a skip link to the tab bar, `role="dialog"` on every modal, heading levels that no longer
  jump, a 44px "Sell", and a Skill Test panel whose primary action looks like one.
- **Character creation's Previous / Next Step row is sticky**, because a stage can be taller than
  a landscape phone and that row is the only way on from every one of them.
- **The Map showed fixed text to everyone** — "VAULT 13", "HOME: Vault 13" and "! ACTIVE QUEST:
  Clear out the Radroaches" — regardless of the Dweller's actual Vault number and rolled Blocker.
  Square 13 is correct (the middle of the grid is where every Vault sits); the NUMBER is a
  different thing and was being confused with it. Fixed, and because the Map pins a detail panel
  to the bottom of the page where the floating tools hover — with no way to scroll its text clear
  — the Map docks the tools into the tab-bar strip as well.

**What is NOT an app fault**

- **`health --only update` fails and cannot pass.** Both of its reloads report *no saved data
  lost*; the stall is `at /round, vitals MISSING: not found`. play-bots' runner opens pages with
  `serviceWorkers: "block"` (`core/runner.js:32`) and its static server answers any unknown path
  with the literal text "not found", so reloading a deep SPA route there cannot work. The app has
  two safety nets in production and both were measured: the service worker serves the app shell
  for every navigation (`dist/sw.js`, the `req.mode === 'navigate'` branch) — a reload on `/round`
  against a plain no-fallback server kept the stage and the Director — and GitHub Pages serves
  `public/404.html` as the SPA fallback.
- **71 "two controls on top of each other" warnings in `bots:ui`** are a clipping artifact: an
  element's rectangle reaches into the tab bar's band while `overflow-y-auto` clips it, so about
  a pixel is visible. Measured at desktop: grid square "1" runs 734–792, `main` ends at 735, the
  nav runs 735–800. Deliberately NOT blanket-accepted, so a real overlap still shows up.
- **Three cited pages (249, 293, 318) are past the end of the extracted rulebook text** in
  `Data/*.md` and could not be checked against it.
- **`run --tabs --chaos` does not apply.** This is a solo game: the adapter's `network` is
  `() => null`, so there are no phone-each modes and no security rules to probe.

**Where it stands, 21 Dec 2026**

| Check | Result |
|---|---|
| `bots:quick` | pass — 57 actions, clean, 35/41 rules checked, 0 gaps |
| `bots:explore` | **48 screens · 0 fail · 0 warn** (was 35 screens · 3 fail) |
| `bots:rules` | **0 fail · 0 warn** — 600 physical d20 rolls fair, 6 worked examples, random states, data tables, planted bugs all caught (was 7 fails) |
| `bots:ui` | **48/48 pictures approved · 0 fail**, 85–90 clipping warnings |
| `bots:ux:all` | **ease 100/100 · 0 fail · 156 warn** over 207 runs (was ease 99 · 3 fail · 254 warn) |
| `bots:health` | 0 fail on saves, soak and speed; 1 fail on `update`, which cannot pass (above) |
| `tsc -b --noEmit` | clean |
| `eslint` | 14 problems, unchanged baseline |

That one UX fail turned out not to be flakiness after all, and is fixed. The chaos persona's
rotate snapshots the screen 150 ms into landscape, and at 844×390 creation Stage 4 is read-only,
so Previous / Next Step is the only thing on it. The row had been made sticky, but **sticky
anchors to the nearest scrolling ancestor**, and the creation wrapper was `min-h-screen` with
`overflow-y-auto` — a min-height box grows to its content, so it never scrolls (measured:
clientHeight 531, scrollHeight 531) and the body scrolls instead. Sticky had zero range. The card
itself is now the scrollport (`h-screen` wrapper, `flex-1 min-h-0 overflow-y-auto` card), and all
seven stages show their way on at 390×844, 320×568, 844×390 and 1280×800 without scrolling.
**All 207 runs now pass: ease 100/100, 0 fail, 156 warn.**

The UI warning count wobbles between 85 and 90 across identical runs, because it depends on where
each screen happens to be scrolled. Both numbers are the same clipping artifact.

**Worth knowing for next time**

- The dice fairness check rolls real 3D dice: about 3.5 seconds each, so the default 600 rolls is
  about 35 minutes. `--rolls 60` is enough while working on something else.
- Six hundred rolls in a row leave the app in states a short run never reaches. A check that opens
  a panel must clear what is already on screen first, and must not press a toggle twice.
- `u.sees()` looks at CONTROLS, not page text (`core/ux/observe.js`), so a counter like "TAGS: 2/2"
  is invisible to it. Read state off the controls' own attributes instead.
- `closeDialogs` only knows `[data-bot=ack]` and `[aria-label=Dismiss]`. The app-wide alert's one
  button is a plain "OK", so it has to be pressed by name.

---

## First-user sweep, 10 Dec 2026 — what it taught

Full report: `docs/sweep-2026-12-10.md`. The method: a newcomer on a phone, finding every control
only by its visible words, with a purpose-built Playwright driver that never looks at a `data-bot`
tag. Six lessons worth keeping.

**A die rolled inside a `find()` predicate re-rolls per row.** `QUEST_GOALS.find(g => g.roll ===
rollD20())` looks right and is a coincidence generator: on a 20-row table it misses **36%** of the
time and skews the rest towards the top. Roughly a third of one-tap characters began with the
placeholder "Unknown Goal". Three sites had it. Always `rollOn(TABLE)` — the helper rolls once.

**"There is nothing to check here" is how bugs hide.** `create.quest` was marked `manual`, reasoning
that "which Goal and Blocker you roll is the story the game is about — there is no right answer to
check". True of the choice, false of the outcome: *that it is a Goal the book has* is perfectly
checkable, and nothing was looking. **A rule is only manual when NOTHING about it can be checked.**

**A control nobody can read is not a control.** Stage 3 asks for exactly 2 Tag Skills; the toggle
was a 16px button with no text, no `aria-label`, and nothing drawn in it until it was already on.
The journey could not be completed from the screen, and a screen reader got silence. The test that
pins it taps skills **by name**, so it only passes while the control says what it is.

**Writing the test finds more than the fix did.** `build-your-own` and `keep-my-dweller` reach
Stage 6 and the Skill Test, which no task had ever opened — and immediately turned up four unnamed
dice buttons, two `<select>`s whose visible labels were not associated with them, 32px steppers and
a heading-order jump. **A screen no test visits is a screen with no findings, not a screen with no
bugs.**

**`flex-1 overflow-y-auto` is a trap at large text.** Creation forced itself into the viewport with
an inner scroller. At 200% text that pane collapsed to **zero height** around 1048px of content, so
the stage's controls sat 500px below the fold, unreachable. Adding `min-h-0` only changed which way
it broke (before: the nav row overlapped the content). Let the **page** scroll.

**Never pipe a long test run through `tail`.** `bots:ux:all` was run as `... | tail -5`, so 185 of
its 190 result lines were never captured. Later, seeing 13 runs marked `✗ stuck`, I grepped those
saved outputs for `✗`, found none, and concluded my own diff had broken them. It had not: running
the identical command on the pre-sweep commit shows the same runs stuck there too — **4 of 4**,
against 2 of 4 on the new code. Two separate causes were then guessed and asserted before the
comparison was run. **Redirect a long run to a file; and when something looks like a regression,
run the old code before saying so.**

The real cause, from the report: `server 404 (not the app) · 0 taps`. The `parent-child` and `chaos`
personas carry `reload: true`, and play-bots' static server answers a deep SPA path such as `/round`
with a literal 404 instead of the app's own `404.html` fallback — the artefact `ux.route` already
names. Reload works in the real deployment; a sweep driver that serves `404.html` the way Pages does
confirms it. Not an app defect, and the 13 stuck runs raise no finding, which is why ease stays 100
and `fail` stays 0.

`firstRun` was made to check whether the intro dialog is still open before reaching for its button.
That was done on a wrong theory (that Escape, newly working, was dismissing it under the chaos
personas) and fixed none of the 13 — but it is kept, because a task that assumes a dialog survives
is a task that forbids dismissing it. Note that **`u.sees` is case-sensitive**: the first version of
that check looked for "Your story begins" and never matched a heading CSS renders in capitals, which
made things worse (28 stuck) until it asked the DOM for `[role=dialog]` instead.

**A guard that watches state fires mid-flow.** The `/creation` redirect — added so Back could not
offer to re-roll over a live save — threw the player out of Stage 7 the instant they generated their
quest, because that is the moment a Dweller starts existing. It answers the question **once, on
arrival**, via a `useState` initializer. Three more of my own regressions were caught the same way,
including a renamed dialog silently voiding the `ux.accept` entry that named it by its old title:
**an accept keyed on a label stops covering anything the moment you change the label.**

---

## Chapter 3 (Character Creation) Rules Audit — ✅ DONE

Full line-by-line audit of the creation flow against the Chapter 3 rulebook text. Verified correct: Population/Reputation ranges + sole-survivor skip, Linked-NPC 4-column rolls and all four NPC sub-tables, Vault Number 1-122, all 32 Known Vaults (numbers/truths/regions), the full 20-row G.O.A.T. table with ranks, the 17-entry Skill Item Table, 15+INT / INT-bonus skill pools with the 5-rank cap and exactly 2 Tags, HP = 5+END, Luck = ⌈LCK/2⌉, Level 1, AP = 0 capped by AGI, the 20-entry Goal table, all 10 Blocker types with correct ranges, outer-edge Blocker Location, and the Unknown-Location skip.

Deviations found and fixed:
- **Missing `Throwing` skill** — the skill list had 16 of the book's 17 skills; added `Throwing` (AGI) to `initialSkills` (`gameState.ts`). Previously G.O.A.T. Throwing ranks were dropped and combat "Thrown Weapon" always resolved at rank 0.
- **Vault Experiment Truths misaligned** for rolls 6/7/8/12 (`creationTables.ts`) — corrected to the book: AI = Cameras/Security turrets; Military Perfection = Spotless/Disciplined residents; Pharmaceutical Trials = Laboratories/Test subject cells; Calvinist Reversal = Communist ideals/Degeneration.
- **Starting Supplies** — creation granted 7 (default 5 + 2); the book grants exactly 2. Default `supplies` set to 2 and `handleFinish` sets it absolutely.
- **SPECIAL base** — default Attributes were 5; the book starts each at 4 before the +12 buy. Default set to 4s so Step 2 begins from the book baseline (the final 12-point spread was already enforced).

Known remaining simplification (by design, not yet changed): starting Skill-Item gear is stored as type `Equipment`, so a starting weapon/armor isn't auto-classified as Weapon/Armor — combat is skill-driven so this doesn't affect resolution.

---

## Chapter 4 (How to Play) Rules Audit — ✅ DONE

Line-by-line audit of the skill-test engine, Luck/AP, the Oracle, and combat against Chapter 4. Verified correct: TN = Skill Rank + Governing Attribute; 2d20 with each die ≤ TN a Success; pass when Successes ≥ Difficulty; Critical Success on Natural 1 or a Tagged roll ≤ Skill Rank (one crit per die); AP gained on excess Successes and capped at Agility; Additional-Success AP spends; Try-Your-Luck (TN = Luck); the Oracle (Likely 1d20 6+, 50/50 low die 11+, Unlikely high die 16+) and Cheat-the-Oracle; combat flow (player acts → one foe acts in Threat order); Oppose Difficulty = Threat, success = defeat, failure = Threat −1 (min 1); Damage → HP loss; Radiation → HP loss + stacking max-HP injury; injuries on 0 HP with overkill added to the roll.

Deviations found and fixed:
- **AP could buy extra d20s** — not a rule. Chapter 4 allows spending AP only to re-roll a die or buy an Additional Success. Removed the "spend AP for extra dice" control everywhere (`RoundTab` ActionResolver, `CombatView`, `SkillTestModal`); Skill Tests are always 2d20. (This reverses the earlier combat-redesign choice, per an explicit follow-up decision to enforce strict RAW.)
- **"In Cover" blocked ranged attacks** — corrected to the Oppose modifier: a target in cover is +1 Difficulty to ranged, not impossible (`CombatView`).
- **Natural 20 at very high TN** — a 20 now always registers a Complication even when it also counts as a Success (`skillTest.ts`, `SkillTestModal`).

Known minor deviations (flagged, not changed): foe Threat ties aren't randomized with a d20; the AP re-roll auto-picks the worst die and is only offered after a failed test (book lets you pick any die before resolving); loot applies at the moment of defeat rather than once you're no longer In Danger; combat Oppose doesn't surface its Additional-Success spends (reduce a nearby foe's Threat, choose who acts next, explosive multi-defeat); "Play the Odds" is an encounter re-roll rather than a ±Luck adjust to an arbitrary table roll.

---

## Chapter 5 (Telling Your Story) Rules Audit — ✅ DONE

Audit of the Round engine (`RoundTab.tsx`), the Action stat blocks (`actions.ts`), and encounter/location generation (`encounters.ts`) against Chapter 5. **`actions.ts` is faithful** — every Action's Difficulty, Solutions (attribute + skill, incl. off-attribute combos like PER Survival for Scavenge and END Big Guns for Oppose), Modifiers, Success/Failure, Additional Successes, and Complications match the book. Round flow (Travel → Encounter → Take Action → Journal), orthogonal adjacency, 1-Supply/-2-HP travel cost, Impassable squares, inhabitant/icon/truth generation, explored-vs-unexplored handling, encounter tables + journal prompts, Blocker Encounters, Safe-vs-Dangerous action gating, Rest/Trade/Find Supplies/Patch Up/Level Up all verified correct.

Deviations found and fixed:
- **Meet fabricated a new NPC** and wrongly awarded the "new face" +1 XP each time. Corrected: Meet now visits an existing NPC at the Location, learns a Secret, and attaches the Side Quest to that giver — no new NPC, no bonus XP.
- **Endure + Heavy Armor** could still be reduced to 0 HP. Corrected: a successful Endure in Heavy (non-Power) Armor now cannot drop you below 1 HP (`CombatView`).

Second-pass fixes (all four selected open items resolved):
- **Dangerous actions unified through the combat engine.** Every danger-resolution entry point — the encounter's Fight / Talk Down / Outwit / Flee and the Action-stage Dangerous Actions — now opens `CombatView` with the mode preselected (`initialAction` prop; `startCombatWithMode` + `DANGER_MODE` map), so the book's full success/failure consequences always apply. De-escalate and Outwit failures now have **two** foes act (`concludePlayerTurn(foeActions)`).
- **Scavenge failure** now spawns the protecting Foe + a Combat State and sets Danger.
- **Modify & Repair** now picks the target item **before** the roll; a failed roll applies Broken (or destroys an already-Broken item).
- **Pay a Doctor / Pay an Expert** ("Special" solutions) now auto-succeed for Caps (1 for Patch Up, 3 for Mod & Repair, Settlement only) with no AP Additional Successes.
- **Irradiated locations** now charge 1 Rad on travel out, at encounter start and finish, and after each Safe-Action test (in addition to travel in).

Still-open minor item: the "after any Safe Action" irradiation fires after *tested* safe actions; no-test safe actions (Rest, Level Up) don't trigger it.

---

## Chapter 6 (Quests) Rules Audit — ✅ DONE

Audit of the Side Quest pipeline (`questTables.ts`, `generateSideQuest`) against Chapter 6. **Faithful**: Step 1 Reward (d20 with the Mystery 1-10 → re-roll +10), Step 2 Goal (d20 Goal Type with 19-20 = choose any, then d20 on that type's Goal table — all 18 Goal Types present with full 10-range goal lists and their narrative prompt questions), Step 3 Location (d20 1-20, re-roll if it lands on your current location). Complete Side Quest (reward + Secret + 1 XP + 1 LP + reputation step) verified in Chapter 5.

Deviation found and fixed:
- **Reward renegotiation** (pg.146) was missing. Added a per-quest control on the Active Side Quests panel: if the offered reward doesn't fit, spend **1 Luck Point to re-roll** it, or attempt a **CHA (Barter) difficulty-2** test to renegotiate (success re-rolls; one attempt per quest, tracked by a new `renegotiated` flag).

Minor note: side quests generated from encounter `[SIDE QUEST]` tokens don't always record a `giver` name (Meet does).

Note: the actual Reward / Goal-Type / Goal table *contents* live in the Chapter 7 appendix and will be cross-checked when that chapter is audited.

---

## Chapter 7 (Appendices) Rules Audit — ✅ DONE — no deviations

Verified the appendix data against the rulebook. **Everything matches; no code changes were required.**

- **Perks** (`perks.ts`): all 40 perks present with exact Ranks and Requirements (attribute minimums + level gates), and `meetsPerkRequirements` enforces them.
- **Foe stat blocks** (`bestiary.ts`): every foe (Creatures, Super Mutants, Feral Ghouls, Robots, Raiders, Institute, Brotherhood, Zetan) matches on Threat, Aggressive/Cautious/Crafty d20 ranges, damage values/types, weapon/job variants, and special abilities. `combatEngine.ts` implements the per-foe turn effects faithfully. (A few book stat blocks are OCR-garbled — Mirelurk Queen's spawn placement, the First-Gen Synth's overlapping ranges, Super Mutant damage lines — and the app took the sensible non-overlapping reading.)
- **Combat States** (`encounters.ts`): all 20 entries and effects match.
- **Settlement Reputation** (`characterTables.ts`): 1-4 Hostile, 5-12 Cautious, 13-17 Neutral, 18-20 Friendly, plus the Vilified/Idolized progression rules (distinct from the Ch.3 Vault reputation bands).
- **Foe Type** table (1-6 Creature … 20 Zetans), **Injury** (2d20; overkill added to the type roll), **Quantity** (1-4 One … 17-19 roll-twice-reroll-16+, 20 endless), and the master **Loot** table (1-2 ranged … 19-20 oddity) all match.
- Spot-checked and correct: **Dangerous NPC** Threat bands (1-8/9-16/17-20), **Miraculous Escape** ranges, **Chem** values (Stimpak 1, Super Stimpak 2, Jet 1, Fury 3, X-Cell 4).

Not exhaustively re-typed against the book (very likely faithful given the above, but not line-verified): the full weapon/armor/scrap/oddity value tables and the NPC-generation word lists (names/features/secrets/truths).

---

## Full Rulebook Audit — COMPLETE (Chapters 3–7)

All five gameplay chapters have been audited against the rulebook. Deviations found were fixed and merged: Ch.3 (4 fixes), Ch.4 (3 fixes incl. removing non-RAW AP-extra-dice), Ch.5 (6 fixes), Ch.6 (1 fix — reward renegotiation). Ch.7 required no changes. The app is a faithful implementation of *Fallout: Wasteland Wanderer*.

### Minor procedural items — all closed out
The remaining small deviations flagged during the audit are now resolved:
- **Foe Threat ties** are broken randomly (via each foe's random id as a stable tiebreaker) in `runFoeTurn` (pg.98).
- **Loot timing**: defeated foes are collected during the fight and looted once at the end (victory/talk/flee), matching "loot once you are no longer In Danger" (pg.99) — `defeatedFoes` + `finishCombat`.
- **Oppose Additional Successes** (pg.138) are now offered after a winning Oppose with AP to spend: reduce a nearby foe's Threat, gain a Combat State, choose which foe acts next (`forcedNextActor`), and — with an explosive weapon — defeat lower-Threat foes.
- **Irradiated "after any Safe Action"** now fires for no-test actions too (Rest, Level Up on a real level, Clear Blocker, Complete Side Quest) via a shared `chargeIrradiatedSafeAction` on the completion callbacks.
- **Play the Odds** (pg.94) is now a true ±Luck adjustment of the encounter roll (`encounterAt`, a preview stepper bounded to the Luck Attribute, spending the LP only if the result changes) rather than a blind re-roll.

Remaining known simplification (intentional): the AP re-roll auto-picks the worst die rather than letting you choose which die; Play the Odds is wired to the encounter roll specifically, not every table roll in the app.
