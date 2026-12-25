import { Fragment, useEffect, useMemo, useState } from 'react';
import { useGameState } from '../store/gameState';
import type { Special, EncounterInfo, GearItem } from '../store/gameState';
import { useUIState } from '../store/uiState';
import {
  rollInhabitants, resolveInhabitants, rollIcon, rollWastelandTruth,
  rollSettlementTruth, rollCombatStateEntry, encounterAt
} from '../data/encounters';
import { parseFoesFromScenario, getRandomFoe } from '../data/bestiary';
import type { FoeTemplate } from '../data/bestiary';
import { rollFaction, generateFullNpc, generateDangerousNpc } from '../data/npcTables';
import { generateFoeEncounter, rollSettlementReputation, shiftReputation, rollInjury } from '../data/characterTables';
import type { Reputation, FoeType } from '../data/characterTables';
import { generateSideQuest, rollClearBlocker, rollMainQuestBlocker, rollQuestReward } from '../data/questTables';
import { rollScavenge, rollQuantity, rollCondition, rollArmorMod, rollWeaponMod, rollChems, rollWeapon, rollArmor } from '../data/lootTables';
import { ACTIONS } from '../data/actions';
import type { GameAction } from '../data/actions';
import { runSkillTest, rerollWorstDie } from '../utils/skillTest';
import { perkDifficulty, perkRerolls, perkTravelSupplies, perkPrompts, isRangedSkill } from '../utils/perkEffects';
import type { TestOutcome } from '../utils/skillTest';
import LevelUpModal from '../components/LevelUpModal';
import AnswerBox from '../components/AnswerBox';
import ScreenHint from '../components/ScreenHint';
import NextStep from '../components/NextStep';
import { nextStep } from '../utils/director';
import type { DirectorStep } from '../utils/director';
import CombatView from '../components/CombatView';
import type { PlayerCombatAction } from '../components/CombatView';
import EpilogueModal from '../components/EpilogueModal';
import type { EpilogueKind } from '../components/EpilogueModal';
import { sfx } from '../utils/sound';
import TryYourLuck from '../components/TryYourLuck';
import { renderTokens, stripTokens } from '../utils/tokens';

/** The book writes cross-references as [TOKENS]. Anything shown to the player
 *  goes through here first: beginners who met "You obtain a [QUANTITY] of
 *  [SUPPLIES]" in a result both decided the app was broken. */
const plain = (text: string) => stripTokens(text);
import { Footprints, Zap, Swords, Book, ChevronRight, ChevronDown, Dices, MessageCircle, Brain, Wind, PlusCircle, AlertTriangle, ShieldCheck, Compass, Flag, HelpCircle, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';


/** Damage from outside combat — travel, consequences, a wrong turn.
 *
 *  "When your character Suffers enough Damage to be reduced to 0 HP, they will
 *  also Suffer an Injury" (pg.227). The book does not restrict that to combat,
 *  but only CombatView's applyDamageToPlayer honoured it, so being worn down to
 *  0 on the road cost no Injury at all. Every non-combat source goes through
 *  here instead.
 *
 *  Returns the Injury description when one was Suffered, for the caller's note. */
const sufferDamage = (amount: number): string | null => {
  const s = useGameState.getState();
  const wasUp = s.hp > 0;
  s.updateHp(-amount);
  if (!wasUp || useGameState.getState().hp > 0) return null;
  const inj = rollInjury();
  useGameState.getState().addInjury(inj.description);
  useGameState.getState().appendJournal(`Reduced to 0 HP — INJURY: ${inj.description}`);
  return inj.description;
};

const IMPASSABLE = [3, 8, 21, 24];
const EDGE_SQUARES = [1, 2, 4, 5, 6, 10, 11, 15, 16, 20, 22, 23, 25];
const VAULT_SQUARE = 13;

const STAGES = [
  { id: 'travel', label: 'Travel', icon: Footprints },
  { id: 'encounter', label: 'Encounter', icon: Zap },
  { id: 'action', label: 'Action', icon: Swords },
  { id: 'journal', label: 'Journal', icon: Book }
] as const;

/** In-game calendar: adventures take place in the 2280s (pg.142). */
const gameDate = (day: number) => {
  const date = new Date(2287, 9, 23);
  date.setDate(date.getDate() + (day - 1));
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

// Orthogonal adjacency on the 5x5 grid (diagonals are NOT adjacent, pg.108).
const isAdjacent = (a: number, b: number) => {
  if (a - b === 5 || b - a === 5) return true;
  if (Math.abs(a - b) === 1 && Math.floor((a - 1) / 5) === Math.floor((b - 1) / 5)) return true;
  return false;
};

const ATTR_KEY_MAP: Record<string, keyof Special> = { STR: 'S', PER: 'P', END: 'E', CHA: 'C', INT: 'I', AGI: 'A', LCK: 'L' };

// Dangerous Actions are resolved by the combat engine (CombatView), which
// applies the book's full success/failure consequences.
const DANGER_MODE: Record<string, PlayerCombatAction> = {
  'Oppose': 'Oppose', 'Slaughter': 'Slaughter', 'Outwit': 'Outwit',
  'De-escalate': 'De-escalate', 'Retreat': 'Retreat'
};

// =================================================================
// ACTION RESOLVER — runs one Pick-a-Path action through the 2d20 engine
// =================================================================
function ActionResolver({ action, onDone, onFoes }: { action: GameAction; onDone: () => void; onFoes?: (foes: FoeTemplate[]) => void }) {
  const {
    special, skills, ap, luck, caps, updateAp, updateLuck, updateCaps, appendJournal, updateSupplies,
    updateHp, addGear, removeGear, gear, injuries, removeInjury, currentSector, updateSectorData,
    sectorData, setDanger, markScavenged, markTraded, addNpc, addSideQuest, tradedThisRound,
    addInjury, nextTestModifier, setNextTestModifier, hp, maxHp, rads, supplies, perks
  } = useGameState();

  const effectiveMaxHp = Math.max(1, maxHp - rads);
  const missingHp = Math.max(0, effectiveMaxHp - hp);

  // Default to the solution with the player's best Target Number.
  const [solutionIndex, setSolutionIndex] = useState(() => {
    let best = 0;
    let bestTn = -1;
    action.solutions.forEach((s, i) => {
      if (s.attribute === 'Special' || !s.skill) return;
      const tn = special[ATTR_KEY_MAP[s.attribute]] + (skills.find(k => k.name === s.skill)?.rank ?? 0);
      if (tn > bestTn) { bestTn = tn; best = i; }
    });
    return best;
  });
  const [activeModifiers, setActiveModifiers] = useState<number[]>([]);
  const [tryLuck, setTryLuck] = useState(false);
  const [outcome, setOutcome] = useState<TestOutcome | null>(null);
  const [rerolled, setRerolled] = useState(false);
  /** The dice before an AP re-roll, so the bots can check one — the worst —
   *  was replaced and the Test itself held (pg.146). */
  const [beforeReroll, setBeforeReroll] = useState<number[]>([]);
  const [bonusNotes, setBonusNotes] = useState<string[]>([]);
  const [claimedExtras, setClaimedExtras] = useState<number[]>([]);
  // Trade: the trader's stock (3 loot rolls, no caps results — pg.134).
  const [stock, setStock] = useState<GearItem[]>([]);
  // Mod & Repair: which gear item is on the workbench.
  const [workItemId, setWorkItemId] = useState<string | null>(null);
  // Set when the outcome was bought via a "Pay a Doctor/Expert" Special
  // solution (auto-success; no AP may be spent on Additional Successes).
  const [paidSpecial, setPaidSpecial] = useState(false);

  const solution = action.solutions[solutionIndex];
  const attrKeyMap = ATTR_KEY_MAP;

  const sector = sectorData[currentSector];

  // Settlement Reputation as a social-test modifier (pg.112/218): a wary town
  // is harder to Barter/Speech with; a friendly one easier.
  const repDelta = (() => {
    if (!sector?.isSettlement || !sector.reputation) return 0;
    if (!['Barter', 'Speech'].includes(solution?.skill ?? '')) return 0;
    if (['Vilified', 'Hostile', 'Cautious'].includes(sector.reputation)) return 1;
    if (['Friendly', 'Idolized'].includes(sector.reputation)) return -1;
    return 0;
  })();
  const [repApplied, setRepApplied] = useState(true);

  // Modifiers the app can detect from game state — applied automatically,
  // each one toggleable off.
  const autoMods: { label: string; delta: number }[] = [];
  const truths = sector?.truths ?? [];
  if (action.name === 'Explore' && truths.length > 0) {
    autoMods.push({ label: `Location already has ${truths.length} Truth(s)`, delta: truths.length });
  }
  if (['Find Supplies', 'Scavenge'].includes(action.name) && truths.some(t => t.startsWith('Irradiated'))) {
    autoMods.push({ label: 'This location is badly irradiated', delta: 1 });
  }
  if (action.name === 'Scavenge' && sector?.explored && !sector.scavengeAvailable) {
    autoMods.push({ label: 'You have scavenged this location before', delta: 1 });
  }
  if (action.name === 'Trade' && tradedThisRound) {
    autoMods.push({ label: 'You have already Traded this Round', delta: 1 });
  }
  if (nextTestModifier !== 0) {
    autoMods.push({ label: 'Carried over from your last action', delta: nextTestModifier });
  }
  const [autoModsOff, setAutoModsOff] = useState<number[]>([]);
  const autoDelta = autoMods.reduce((sum, m, i) => sum + (autoModsOff.includes(i) ? 0 : m.delta), 0);

  // Which complication has been picked (one per test).
  const [complicationPicked, setComplicationPicked] = useState<string | null>(null);
  // A Complication asks you to choose which bad thing happens. Until you have,
  // Acknowledge would silently discard the choice, so it waits.
  const needsComplicationChoice =
    outcome !== null && outcome.complications > 0 && action.complications.length > 0 && !complicationPicked;
  const [choiceNotes, setChoiceNotes] = useState<Record<string, string>>({});

  /** Interprets an outcome/complication string and APPLIES its mechanical
   *  effect to the game state. Returns a summary of what happened. */
  const resolveChoiceEffect = (text: string, kind: string): string => {
    const t = text.toLowerCase();
    const applied: string[] = [];

    const dmgMatch = t.match(/suffer (\d+) damage/) ?? t.match(/lose (\d+) ?hp/);
    if (dmgMatch) {
      const n = Number(dmgMatch[1]);
      const inj = sufferDamage(n);
      applied.push(`-${n} HP${inj ? ` · INJURY: ${inj}` : ''}`);
    }
    if (/spend 1 supply|supplies is spoiled|reduce the number received by 1/.test(t)) {
      updateSupplies(-1);
      applied.push('-1 Supply');
    }
    if (t.includes('[injury]')) {
      const inj = rollInjury();
      addInjury(inj.description);
      applied.push(`Injury: ${inj.description}`);
    }
    if (t.includes('lose a medical item or chem')) {
      const med = gear.find(g => g.type === 'Consumable');
      if (med) {
        removeGear(med.id);
        applied.push(`Lost ${med.name}`);
      } else {
        applied.push('No chems to lose — lucky');
      }
    }
    if (/\[dangerous npc/.test(t)) {
      const d = generateDangerousNpc();
      setDanger(true);
      applied.push(`Dangerous NPC arrives: ${d.name} (Threat ${d.threat}, ${d.ability.faction}) — IN DANGER`);
    } else if (/\[creature/.test(t)) {
      const gen = generateFoeEncounter('Creature');
      const foes = gen.scenarios.flatMap(parseFoesFromScenario);
      const final = foes.length ? foes : [getRandomFoe()];
      onFoes?.(final);
      setDanger(true);
      applied.push(`Creatures: ${final.map(f => f.name).join(', ')} — IN DANGER`);
    } else if (/\[foe/.test(t) || t.includes('ambushed')) {
      const gen = generateFoeEncounter();
      const foes = gen.scenarios.flatMap(parseFoesFromScenario);
      const final = foes.length ? foes : [getRandomFoe()];
      onFoes?.(final);
      setDanger(true);
      applied.push(`Foes: ${final.map(f => f.name).join(', ')} — IN DANGER`);
    }
    if (/new \[npc\]|meet a new npc/.test(t)) {
      const npc = generateFullNpc();
      addNpc({
        name: npc.name,
        description: `${npc.age} ${npc.demeanor} ${npc.profession} (${npc.faction}) — Truth: ${npc.truth}`,
        location: currentSector
      });
      applied.push(`Met ${npc.name} (+1 XP)`);
    }
    if (t.includes('[combat state]')) {
      const st = rollCombatStateEntry();
      applied.push(`Combat State: ${st.name} — ${st.description}`);
    }
    if (t.includes('next skill test is increased')) {
      setNextTestModifier(1);
      applied.push('Next test: +1 Difficulty');
    } else if (t.includes('next skill test') && t.includes('reduced')) {
      setNextTestModifier(-1);
      applied.push('Next test: -1 Difficulty');
    }
    if (t.includes('[loot]')) {
      const l = rollScavenge();
      addGear(l);
      applied.push(`Loot: ${l.quantity}x ${l.name}`);
    }
    if (t.includes('1 additional supply') || t.includes('generate 1 additional supply')) {
      updateSupplies(1);
      applied.push('+1 Supply');
    }
    if (t.includes('heal 1 additional hp')) {
      updateHp(1);
      applied.push('+1 HP');
    }
    if (t.includes('[settlement truth]') || t.includes('[wasteland truth]')) {
      const truth = sector?.isSettlement ? rollSettlementTruth() : rollWastelandTruth();
      updateSectorData(currentSector, { truths: [...(sector?.truths ?? []), truth] });
      applied.push(`New Truth: ${truth}`);
    }
    if (t.includes('[icon]')) {
      const icon = rollIcon();
      updateSectorData(currentSector, { truths: [...(sector?.truths ?? []), `Landmark: ${icon}`] });
      applied.push(`New Icon: ${icon}`);
    }
    if (t.includes('out of ammunition') || t.includes('out of ammo')) {
      const box = gear.find(g => g.type === 'Ammo');
      if (box) {
        removeGear(box.id);
        applied.push('Spent an Ammo Box — you keep firing');
      } else {
        const weapon = gear.find(g => g.equipped && g.type === 'Weapon');
        if (weapon) {
          useGameState.setState(state => ({
            gear: state.gear.map(g => g.id === weapon.id ? { ...g, condition: 'Out of Ammo' } : g)
          }));
          applied.push(`${weapon.name} is OUT OF AMMO`);
        }
      }
    }
    if (t.includes('weapon breaks') || t.includes('broken condition')) {
      const weapon = gear.find(g => g.equipped && g.type === 'Weapon');
      if (weapon) {
        useGameState.setState(state => ({
          gear: state.gear.map(g => g.id === weapon.id ? { ...g, condition: 'Broken' } : g)
        }));
        applied.push(`${weapon.name} is BROKEN`);
      }
    }
    if (t.includes('armor is damaged')) {
      const armor = gear.find(g => g.equipped && g.type === 'Armor');
      if (armor) {
        useGameState.setState(state => ({
          gear: state.gear.map(g => g.id === armor.id ? { ...g, condition: 'Damaged' } : g)
        }));
        applied.push(`${armor.name} is Damaged`);
      }
    }

    const summary = applied.length ? applied.join(' • ') : 'Noted — narrate it in your Journal.';
    appendJournal(`${kind}: ${text}\n→ ${summary}`);
    return summary;
  };


  const baseDifficulty = typeof action.difficulty === 'number' ? action.difficulty : 1;
  const modifierDelta = activeModifiers.reduce((sum, i) => sum + (action.modifiers[i].direction === '+' ? 1 : -1), 0);
  // Perks that automatically change this test's Difficulty (pg.150-157).
  const perkCtx = {
    action: action.name,
    skill: solution?.skill,
    attribute: solution?.attribute && solution.attribute !== 'Special'
      ? ATTR_KEY_MAP[solution.attribute] : undefined,
    ranged: isRangedSkill(solution?.skill),
    hpBelowHalf: hp * 2 < effectiveMaxHp
  };
  const perkMods = perkDifficulty(perks, perkCtx);
  const [perkModsOff, setPerkModsOff] = useState(false);
  const perkDelta = perkModsOff ? 0 : perkMods.delta;
  const perkFreeRerolls = perkRerolls(perks, perkCtx);
  const liveDifficulty = Math.max(0, Math.min(5, baseDifficulty + modifierDelta + (repApplied ? repDelta : 0) + autoDelta + perkDelta));
  // Resolving a test can change its own auto-modifiers: Trade calls markTraded()
  // and Scavenge markScavenged() inside applyOutcome, which adds a "+1 already
  // done this Round" the instant the dice land. Freeze the Difficulty the roll
  // actually used, or the result panel shows a number the test never faced and
  // a re-roll is judged against the wrong one.
  const [rolledDifficulty, setRolledDifficulty] = useState<number | null>(null);
  // The modifier lists are long enough to push the roll button off a phone
  // screen, so they start folded away behind a one-line summary.
  const [modsOpen, setModsOpen] = useState(false);
  const modRows = (perkMods.labels.length > 0 ? 1 : 0)
    + (repDelta !== 0 ? 1 : 0) + autoMods.length + action.modifiers.length;
  const difficulty = rolledDifficulty ?? liveDifficulty;

  const applyOutcome = (result: TestOutcome): string[] => {
    const notes: string[] = [];
    if (result.excess > 0) {
      updateAp(1);
      notes.push('+1 AP (extra Successes).');
    }
    if (!result.passed) {
      // Failure auto-effects. Cost-choices resolve themselves: spend the
      // Supply if you have one (HP is precious), otherwise take the hit.
      if (action.name === 'Explore') {
        if (supplies > 0) {
          updateSupplies(-1);
          notes.push('Lost your way: -1 Supply (auto — sparing your health).');
        } else {
          const inj = sufferDamage(1);
          notes.push(`Lost your way with empty packs: -1 HP.${inj ? ` INJURY: ${inj}` : ''}`);
        }
      }
      if (action.name === 'Trade') {
        // Failed barter: you can still buy, at double prices (pg.134).
        markTraded();
        const items: GearItem[] = [];
        while (items.length < 3) {
          const item = rollScavenge();
          if (item.type === 'Currency') continue;
          items.push(item);
        }
        setStock(items);
        notes.push('The trader senses your desperation — everything costs DOUBLE.');
      }
      if (action.name === 'Scavenge') {
        // Failure (pg.133): the loot is guarded — a Foe appears; a Combat State
        // decides whether you are In Danger.
        markScavenged();
        const gen = generateFoeEncounter();
        const parsed = gen.scenarios.flatMap(parseFoesFromScenario);
        const final = parsed.length ? parsed : [getRandomFoe()];
        onFoes?.(final);
        setDanger(true);
        const st = rollCombatStateEntry();
        notes.push(`The loot is guarded! ${final.map(f => f.name).join(', ')} appear — Combat State: ${st.name}. You are IN DANGER.`);
      }
      if (action.name === 'Modify and Repair Gear') {
        // Failure (pg.132): the chosen item gains Broken; if already Broken, it
        // is destroyed.
        const item = gear.find(g => g.id === workItemId);
        if (item) {
          if (item.condition === 'Broken') {
            removeGear(item.id);
            notes.push(`You wreck it beyond saving — ${item.name} is destroyed.`);
          } else {
            useGameState.setState(s => ({
              gear: s.gear.map(g => g.id === item.id ? { ...g, condition: 'Broken' } : g)
            }));
            notes.push(`Botched the job — ${item.name} is now BROKEN.`);
          }
        }
      }
      return notes;
    }
    switch (action.name) {
      case 'Find Supplies': {
        const q = rollQuantity();
        updateSupplies(q.amount);
        notes.push(`Gained ${q.amount} Supplies${q.endless ? ' (a seemingly endless cache!)' : ''}.`);
        break;
      }
      case 'Scavenge': {
        const loot1 = rollScavenge();
        const loot2 = rollScavenge();
        addGear(loot1);
        addGear(loot2);
        markScavenged();
        notes.push(`Loot: ${loot1.quantity}x ${loot1.name} and ${loot2.quantity}x ${loot2.name}.`);
        break;
      }
      case 'Explore': {
        const truth = sector?.isSettlement ? rollSettlementTruth() : rollWastelandTruth();
        updateSectorData(currentSector, { truths: [...(sector?.truths ?? []), truth] });
        notes.push(`New Location Truth: ${truth}`);
        break;
      }
      case 'Meet': {
        // Book (pg.129): Meet visits a KNOWN NPC already in your Location —
        // learn their Secret and get a Side Quest from them. It does NOT create
        // a new NPC (so it grants no "new face" +1 XP).
        const here = useGameState.getState().npcs.filter(n => n.location === currentSector);
        const giver = here[0];
        const secret = generateFullNpc().secret;
        const quest = generateSideQuest(currentSector);
        addSideQuest({
          goalType: quest.goalType, goal: quest.goal, questions: quest.questions,
          reward: quest.rewardName, rewardDesc: quest.rewardDescription,
          location: quest.location, giver: giver?.name, status: 'Active'
        });
        notes.push(`${giver?.name ?? 'The NPC'} shares a secret: ${secret}`);
        notes.push(`New Side Quest [${quest.goalType}]: ${quest.goal} (Location ${quest.location}, Reward: ${quest.rewardName})`);
        notes.push(`Prompt: ${quest.questions}`);
        break;
      }
      case 'Patch Up': {
        // Auto-pick when one option is clearly right.
        if (injuries.length === 0) {
          updateHp(4);
          notes.push('Healed 4 HP (no injuries to treat).');
        } else if (missingHp === 0) {
          notes.push(`Treated injury: ${injuries[0]} (already at full HP).`);
          removeInjury(0);
        }
        // Otherwise both options matter — the choice buttons appear below.
        break;
      }
      case 'Trade': {
        markTraded();
        // Stock: roll loot 3 times, re-rolling Caps results (pg.134).
        const items: GearItem[] = [];
        while (items.length < 3) {
          const item = rollScavenge();
          if (item.type === 'Currency') continue;
          items.push(item);
        }
        setStock(items);
        notes.push('The trader lays out their wares.');
        break;
      }
      case 'De-escalate':
      case 'Oppose':
      case 'Slaughter':
      case 'Outwit':
        setDanger(false);
        notes.push('The threat is dealt with — you are Safe again.');
        break;
      case 'Retreat':
        setDanger(false);
        notes.push('You escape! Travel to an adjacent explored Location and end the Round (Journal stage).');
        break;
    }
    return notes;
  };

  const roll = () => {
    if (action.name === 'Modify and Repair Gear' && !workItemId) return;

    // "Pay a Doctor" (Patch Up) / "Pay an Expert" (Mod & Repair): in a
    // Settlement, spend Caps to automatically succeed — no dice, and no AP may
    // be spent on Additional Successes (pg.130/132).
    if (solution?.attribute === 'Special') {
      const cost = action.name === 'Patch Up' ? 1 : 3;
      if (!sector?.isSettlement) {
        appendJournal(`${solution.label}: only available in a Settlement.`);
        return;
      }
      if (caps < cost) {
        appendJournal(`Not enough Caps to pay (need ${cost} Stack${cost > 1 ? 's' : ''}).`);
        return;
      }
      updateCaps(-cost);
      setRolledDifficulty(difficulty);
      const auto: TestOutcome = {
        rolls: [], targetNumber: 0, critThreshold: 0,
        successes: Math.max(1, difficulty), complications: 0, passed: true, excess: 0, tryLuck: false
      };
      setPaidSpecial(true);
      sfx.success();
      setOutcome(auto);
      setBonusNotes(applyOutcome(auto));
      appendJournal(`${action.name}: paid ${cost} Stack${cost > 1 ? 's' : ''} of Caps for an expert — automatic success.`);
      return;
    }

    // Mod & Repair cost (pg.132): consume one piece of Scrap, or 3 Stacks of Caps.
    if (action.name === 'Modify and Repair Gear') {
      const scrap = gear.find(g => g.type === 'Junk');
      if (scrap) {
        removeGear(scrap.id);
        appendJournal(`Spent scrap for the job: ${scrap.name}.`);
      } else if (caps >= 3) {
        updateCaps(-3);
        appendJournal('Spent 3 Stacks of Caps on parts.');
      } else {
        appendJournal('Cannot Mod & Repair: no Scrap and fewer than 3 Stacks of Caps.');
        onDone();
        return;
      }
    }
    if (tryLuck) {
      if (luck < 1) return;
      updateLuck(-1);
    }
    setRolledDifficulty(difficulty);
    // The carried modifier applies to this one test only.
    if (nextTestModifier !== 0) setNextTestModifier(0);
    const result = runSkillTest(special, skills, {
      attribute: attrKeyMap[solution?.attribute ?? 'STR'] ?? 'S',
      skillName: solution?.skill ?? 'Athletics',
      difficulty,
      tryLuck
    }, special.L);
    if (result.passed) sfx.success(); else sfx.failure();
    setOutcome(result);
    setBonusNotes(applyOutcome(result));
    appendJournal(
      `${action.name} — ${solution?.label ?? ''} (Diff ${difficulty}, TN ${result.targetNumber}${result.tryLuck ? ', Trying Luck' : ''})\n` +
      `Rolled: ${result.rolls.join(', ')} → ${result.passed ? 'PASSED' : 'FAILED'} (${result.successes}/${difficulty}${result.complications ? `, ${result.complications} complication(s)` : ''})`
    );
  };

  const handleReroll = () => {
    if (!outcome || rerolled || ap < 1) return;
    updateAp(-1);
    setBeforeReroll([...outcome.rolls]);
    const next = rerollWorstDie(outcome, difficulty);
    setRerolled(true);
    setOutcome(next);
    setBonusNotes(applyOutcome(next));
    appendJournal(`Re-rolled one die (1 AP): ${next.rolls.join(', ')} → ${next.passed ? 'PASSED' : 'FAILED'}`);
  };

  // Perk re-rolls (Ghost, Infiltrator, Black Widow/Lady Killer, Can do!) are
  // free — they cost no AP and are separate from the AP re-roll.
  const [perkRerollUsed, setPerkRerollUsed] = useState(false);
  const handlePerkReroll = (label: string) => {
    if (!outcome || perkRerollUsed) return;
    const next = rerollWorstDie(outcome, difficulty);
    setPerkRerollUsed(true);
    setOutcome(next);
    setBonusNotes(applyOutcome(next));
    appendJournal(`${label}: re-rolled → ${next.rolls.join(', ')} → ${next.passed ? 'PASSED' : 'FAILED'}`);
  };

  const claimExtra = (index: number) => {
    if (ap < 1 || claimedExtras.includes(index)) return;
    updateAp(-1);
    setClaimedExtras([...claimedExtras, index]);
    const text = action.additionalSuccess[index];
    const note = resolveChoiceEffect(text, 'Additional Success (1 AP)');
    setChoiceNotes(prev => ({ ...prev, [text]: note }));
  };

  // ===== REST: one-tap smart heal (context picks the resources) =====
  if (action.name === 'Rest') {
    // In a settlement you may pay with Caps too — spend Caps first to save
    // Supplies for the road. In the wasteland, Supplies only.
    const inSettlement = !!sector?.isSettlement;
    const capsToSpend = inSettlement ? Math.min(missingHp, caps) : 0;
    const suppliesToSpend = Math.min(missingHp - capsToSpend, supplies);
    const healAmount = capsToSpend + suppliesToSpend;

    const doRest = () => {
      if (capsToSpend > 0) updateCaps(-capsToSpend);
      if (suppliesToSpend > 0) updateSupplies(-suppliesToSpend);
      updateHp(healAmount);
      appendJournal(`Rested: spent ${[capsToSpend > 0 ? `${capsToSpend} Stack(s) of Caps` : '', suppliesToSpend > 0 ? `${suppliesToSpend} Supplies` : ''].filter(Boolean).join(' + ')} → healed ${healAmount} HP (${Math.min(hp + healAmount, effectiveMaxHp)}/${effectiveMaxHp}).`);
      onDone();
    };

    const costLabel = [
      capsToSpend > 0 ? `${capsToSpend} Caps` : null,
      suppliesToSpend > 0 ? `${suppliesToSpend} Supplies` : null
    ].filter(Boolean).join(' + ');

    return (
      <div className="border-2 border-[#14FF00] p-4 bg-[#051a05] space-y-3">
        <h3 className="font-bold text-white">Rest {inSettlement ? '(Settlement — Caps accepted)' : '(Wasteland — Supplies only)'}</h3>
        <p className="text-sm normal-case opacity-80">"{action.quote}"</p>
        <div className="text-sm normal-case">
          HP {hp}/{effectiveMaxHp} • {supplies} Supplies • {caps} Caps
        </div>
        {healAmount > 0 ? (
          <button onClick={doRest} data-bot="rest-go" className="w-full border-2 border-[#14FF00] p-3 font-bold hover:bg-[#14FF00] hover:text-black animate-pulse">
            Rest — spend {costLabel}, heal {healAmount} HP{hp + healAmount >= effectiveMaxHp ? ' (to full)' : ''}
          </button>
        ) : (
          <div className="text-amber-400 text-sm normal-case border border-amber-400/50 p-2">
            {missingHp === 0 ? 'You are already at full health.' : 'Nothing left to spend — find Supplies first.'}
          </div>
        )}
        <button onClick={onDone} className="w-full border border-[#14FF00] p-2 hover:bg-[#14FF00] hover:text-black">Back</button>
      </div>
    );
  }

  // No-test actions resolve immediately.
  if (action.difficulty === null) {
    return (
      <div className="border-2 border-[#14FF00] p-4 bg-[#051a05] space-y-3">
        <h3 className="font-bold text-white">{action.name}</h3>
        <p className="text-sm normal-case opacity-80">"{action.quote}"</p>
        {action.requirement && <p className="text-xs normal-case text-amber-400">{action.requirement}</p>}
        <ul className="text-sm normal-case space-y-1">
          {action.success.map((s, i) => <li key={i}>• {plain(s)}</li>)}
        </ul>
        <button onClick={onDone} data-bot="ack" className="w-full border border-[#14FF00] p-2 bg-[#051a05] hover:bg-[#14FF00] hover:text-black sticky bottom-0">Done</button>
      </div>
    );
  }

  if (outcome) {
    // Only ask when BOTH options genuinely matter (hurt AND injured).
    const patchUpChoice = action.name === 'Patch Up' && outcome.passed && injuries.length > 0 && missingHp > 0;
    return (
      <div className="border-2 border-[#14FF00] p-4 bg-[#051a05] space-y-3">
        <h3
          className={`text-2xl font-bold text-center ${outcome.passed ? 'text-[#14FF00]' : 'text-red-500'}`}
          data-bot="roll-result"
          data-bot-rolls={outcome.rolls.join(',')}
          data-bot-rerolled={String(rerolled)}
          data-bot-wasrolls={beforeReroll.join(',')}
          data-bot-tn={outcome.targetNumber}
          data-bot-crit={outcome.critThreshold}
          data-bot-difficulty={difficulty}
          data-bot-successes={outcome.successes}
          data-bot-complications={outcome.complications}
          data-bot-passed={String(outcome.passed)}
          data-bot-tryluck={String(outcome.tryLuck)}
          data-bot-action={action.name}
        >
          {action.name}: {outcome.passed ? 'PASSED' : 'FAILED'}
        </h3>
        <div className="text-center text-white">
          Rolled {outcome.rolls.join(', ')} vs TN {outcome.targetNumber} — {outcome.successes} of the {difficulty} success{difficulty === 1 ? '' : 'es'} needed
          {outcome.complications > 0 && <span className="text-red-500 font-bold"> • {outcome.complications} COMPLICATION(S)</span>}
        </div>
        {/* A die inside the Critical range is worth two Successes, which is
            where an odd-looking total comes from. Beginners could do the
            arithmetic and still not see why — the word was never on screen. */}
        {outcome.rolls.filter(r => r <= outcome.critThreshold).length > 0 && (
          <div className="text-center text-xs normal-case text-amber-400">
            Critical! {outcome.rolls.filter(r => r <= outcome.critThreshold).length === 1 ? 'A roll of' : 'Rolls of'}{' '}
            {outcome.rolls.filter(r => r <= outcome.critThreshold).join(' and ')} landed in your Critical range
            (at or under {outcome.critThreshold}), so {outcome.rolls.filter(r => r <= outcome.critThreshold).length === 1 ? 'it counts' : 'each counts'} twice.
          </div>
        )}

        {!rerolled && !outcome.passed && ap >= 1 && (
          <button onClick={handleReroll} data-bot="reroll" data-bot-rolls={outcome.rolls.join(',')} className="w-full border border-amber-400 text-amber-400 p-2 text-sm hover:bg-amber-400 hover:text-black">
            Spend 1 AP: Re-roll worst die
          </button>
        )}

        {!perkRerollUsed && !outcome.passed && perkFreeRerolls.map(label => (
          <button key={label} onClick={() => handlePerkReroll(label)}
            className="w-full border border-cyan-400 text-cyan-400 p-2 text-xs normal-case hover:bg-cyan-400 hover:text-black">
            {label} (free)
          </button>
        ))}

        {(() => {
          const at = action.name === 'Modify and Repair Gear' ? 'modrepair'
            : ['Scavenge', 'Find Supplies'].includes(action.name) ? 'scavenge' : null;
          const prompts = at ? perkPrompts(perks, at) : [];
          return prompts.length > 0 && outcome.passed ? (
            <div className="border border-cyan-400/50 p-2 text-[11px] normal-case space-y-1">
              <div className="font-bold uppercase text-cyan-400">Your perks apply here:</div>
              {prompts.map(t => <div key={t} className="text-cyan-400">• {t}</div>)}
            </div>
          ) : null;
        })()}

        <div className="text-sm normal-case space-y-1 border-t border-[#14FF00]/30 pt-2">
          {(outcome.passed ? action.success : action.failure).map((s, i) => (
            <li key={i} className="list-none">• {plain(s)}</li>
          ))}
          {bonusNotes.map((n, i) => <div key={`b${i}`} className="text-[#14FF00] font-bold">» {n}</div>)}
        </div>

        {patchUpChoice && (
          <div className="flex gap-2">
            <button
              onClick={() => { updateHp(4); appendJournal('Patch Up: healed 4 HP.'); onDone(); }}
              className="flex-1 border border-[#14FF00] p-2 text-sm hover:bg-[#14FF00] hover:text-black"
            >Heal 4 HP</button>
            {injuries.length > 0 && (
              <button
                onClick={() => { appendJournal(`Patch Up: treated injury — ${injuries[0]}.`); removeInjury(0); onDone(); }}
                className="flex-1 border border-[#14FF00] p-2 text-sm hover:bg-[#14FF00] hover:text-black"
              >Remove Injury</button>
            )}
          </div>
        )}

        {/* ===== Trade shop (pg.134): Value = Stacks of Caps; mods/conditions surcharge; double on failure ===== */}
        {action.name === 'Trade' && stock.length > 0 && (
          <div className="border border-amber-400/60 p-2 space-y-1">
            <div className="text-xs font-bold text-amber-400">TRADER'S STOCK (you have {caps} Stacks of Caps):</div>
            {stock.map(item => {
              const surcharge = (item.mods?.length ?? 0) + (item.condition?.match(/Pristine|Sturdy|Well-loved/) ? 1 : 0);
              const price = ((item.value ?? 1) + surcharge) * (outcome.passed ? 1 : 2);
              return (
                <div key={item.id} className="flex justify-between items-center text-xs normal-case border-b border-amber-400/20 pb-1">
                  <span>{item.quantity > 1 ? `${item.quantity}x ` : ''}{item.name}</span>
                  <button
                    onClick={() => {
                      updateCaps(-price);
                      addGear(item);
                      setStock(stock.filter(s => s.id !== item.id));
                      appendJournal(`Bought ${item.name} for ${price} Stack(s) of Caps.`);
                    }}
                    disabled={caps < price}
                    className="border border-amber-400 text-amber-400 px-2 py-0.5 hover:bg-amber-400 hover:text-black disabled:opacity-30 uppercase"
                  >
                    Buy ({price} ⛃)
                  </button>
                </div>
              );
            })}
            {outcome.passed && (
              <>
                <div className="text-xs font-bold text-amber-400 pt-1">SELL (gain the item's Value in Stacks):</div>
                {gear.filter(g => (g.value ?? 0) > 0 && !g.equipped).slice(0, 6).map(item => (
                  <div key={item.id} className="flex justify-between items-center text-xs normal-case border-b border-amber-400/20 pb-1">
                    <span>{item.name}</span>
                    <button
                      onClick={() => {
                        updateCaps(item.value ?? 1);
                        removeGear(item.id);
                        appendJournal(`Sold ${item.name} for ${item.value ?? 1} Stack(s) of Caps.`);
                      }}
                      className="border border-amber-400 text-amber-400 px-3 min-h-11 shrink-0 hover:bg-amber-400 hover:text-black uppercase"
                    >
                      Sell (+{item.value ?? 1} ⛃)
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ===== Mod & Repair workbench (pg.132) ===== */}
        {action.name === 'Modify and Repair Gear' && outcome.passed && (
          <div className="border border-amber-400/60 p-2 space-y-1">
            <div className="text-xs font-bold text-amber-400">WORKBENCH — choose an item:</div>
            {gear.filter(g => ['Weapon', 'Armor', 'Equipment'].includes(g.type)).map(item => (
              <button
                key={item.id}
                onClick={() => setWorkItemId(item.id)}
                className={`block w-full text-left text-xs normal-case border p-1.5 ${workItemId === item.id ? 'bg-amber-400/20 border-amber-400' : 'border-amber-400/30'}`}
              >
                {item.name}{item.condition ? ` [${item.condition.split(',')[0]}]` : ''}{item.mods?.length ? ` {${item.mods.join(', ')}}` : ''}
              </button>
            ))}
            {workItemId && (() => {
              const item = gear.find(g => g.id === workItemId);
              if (!item) return null;
              const applyTo = (changes: Partial<GearItem>, log: string) => {
                useGameState.setState(state => ({
                  gear: state.gear.map(g => g.id === workItemId ? { ...g, ...changes } : g)
                }));
                appendJournal(log);
                onDone();
              };
              return (
                <div className="flex gap-1 pt-1">
                  <button
                    onClick={() => {
                      const mod = item.type === 'Armor' ? rollArmorMod() : rollWeaponMod();
                      applyTo(
                        { mods: [...(item.mods ?? []), mod.name], name: `${mod.name} ${item.name}` },
                        `Modified ${item.name}: ${mod.name} — ${mod.description}`
                      );
                    }}
                    className="flex-1 border border-amber-400 text-amber-400 p-1.5 text-[10px] uppercase hover:bg-amber-400 hover:text-black"
                  >Apply Mod</button>
                  <button
                    onClick={() => {
                      const condition = rollCondition();
                      applyTo({ condition }, `Re-conditioned ${item.name}: now ${condition}.`);
                    }}
                    className="flex-1 border border-amber-400 text-amber-400 p-1.5 text-[10px] uppercase hover:bg-amber-400 hover:text-black"
                  >New Condition</button>
                  <button
                    onClick={() => applyTo({ condition: undefined }, `Repaired ${item.name}: condition removed.`)}
                    disabled={!item.condition}
                    className="flex-1 border border-amber-400 text-amber-400 p-1.5 text-[10px] uppercase hover:bg-amber-400 hover:text-black disabled:opacity-30"
                  >Remove Condition</button>
                </div>
              );
            })()}
          </div>
        )}

        {outcome.passed && !paidSpecial && action.additionalSuccess.length > 0 && (
          <div className="border-t border-[#14FF00]/30 pt-2 space-y-1">
            <div className="text-xs font-bold">ADDITIONAL SUCCESSES (1 AP each — AP: {ap}):</div>
            {action.additionalSuccess.map((extra, i) => (
              <button
                key={i}
                onClick={() => claimExtra(i)}
                disabled={(ap < 1 && !claimedExtras.includes(i)) || claimedExtras.includes(i)}
                className={`block w-full text-left text-xs normal-case border p-2 ${claimedExtras.includes(i) ? 'border-[#14FF00] bg-[#14FF00]/20' : 'border-[#14FF00]/40 hover:border-[#14FF00]'} disabled:opacity-40`}
              >
                {claimedExtras.includes(i) ? '✓ ' : ''}{extra}
                {choiceNotes[extra] && <span className="block text-[#14FF00] font-bold">» {choiceNotes[extra]}</span>}
              </button>
            ))}
          </div>
        )}

        {outcome.complications > 0 && (
          <div className="border border-red-500 p-2 text-xs normal-case space-y-1">
            <div className="font-bold text-red-500 uppercase">
              Complication!{' '}
              {complicationPicked
                ? '— resolved:'
                : `Tap the one that happens (1 of ${action.complications.length}):`}
            </div>
            {action.complications.map((c, i) => (
              <button
                key={i}
                onClick={() => {
                  if (complicationPicked) return;
                  setComplicationPicked(c);
                  const note = resolveChoiceEffect(c, 'Complication');
                  setChoiceNotes(prev => ({ ...prev, [c]: note }));
                }}
                disabled={!!complicationPicked && complicationPicked !== c}
                className={`block w-full text-left border p-1.5 ${complicationPicked === c ? 'bg-red-500/20 border-red-500' : 'border-red-500/40 hover:border-red-500'} disabled:opacity-30`}
              >
                {complicationPicked === c ? '✓ ' : ''}{plain(c)}
                {choiceNotes[c] && <span className="block text-[#14FF00] font-bold">» {choiceNotes[c]}</span>}
              </button>
            ))}
          </div>
        )}

        {/* Sticky, so it is always to hand — but it used to stand ON the
            Complication it was asking you to choose, and it stayed pressable,
            which quietly threw the choice away. Both beginners were caught by
            this. It now waits its turn and keeps its distance. */}
        <button
          onClick={onDone}
          data-bot="ack"
          disabled={needsComplicationChoice}
          title={needsComplicationChoice ? 'Pick what goes wrong first' : undefined}
          className={`w-full border-2 border-[#14FF00] p-2 font-bold bg-[#051a05] hover:bg-[#14FF00] hover:text-black mt-3 disabled:opacity-40 disabled:hover:bg-[#051a05] disabled:hover:text-[#14FF00] ${
            // Sticky is a convenience once there is nothing left to read. While
            // a Complication is still to be chosen it is the opposite: it
            // floats over the very options you have to read to choose, which
            // is exactly what caught both beginners.
            needsComplicationChoice ? '' : 'sticky bottom-0'
          }`}
        >
          {needsComplicationChoice ? 'Pick what goes wrong first…' : 'Acknowledge'}
        </button>
      </div>
    );
  }

  return (
    <div className="border-2 border-[#14FF00] p-4 bg-[#051a05] space-y-3">
      <h3 className="font-bold text-white">{action.name} <span className="text-xs opacity-60">({action.category})</span></h3>
      <p className="text-xs normal-case opacity-70">"{action.quote}"</p>
      {action.requirement && <p className="text-xs normal-case text-amber-400">{action.requirement}</p>}
      {action.difficultyNote && <p className="text-xs normal-case opacity-70">{action.difficultyNote}</p>}

      <div>
        {/* "Every instinct says the small number is easiest; it is the
            hardest." Both beginners read the Target Numbers backwards and
            neither found anything on any screen that says which way they run.
            One line, once, where the choice is made. */}
        <div className="text-xs font-bold mb-1">SOLUTION (best pre-selected):</div>
        <div className="text-[11px] normal-case opacity-70 mb-1">
          Each die must land <span className="font-bold">at or under</span> the Target Number, so a higher TN is easier.
        </div>
        {action.solutions.map((s, i) => {
          const tn = s.attribute !== 'Special' && s.skill
            ? special[ATTR_KEY_MAP[s.attribute]] + (skills.find(k => k.name === s.skill)?.rank ?? 0)
            : null;
          return (
            <button
              key={i}
              onClick={() => setSolutionIndex(i)}
              className={`block w-full text-left text-sm border p-2 mb-1 ${i === solutionIndex ? 'bg-[#14FF00] text-black border-[#14FF00] font-bold' : 'border-[#14FF00]/40 hover:border-[#14FF00]'}`}
            >
              {s.label} {s.skill ? `— ${s.attribute} (${s.skill})` : ''}{tn !== null ? ` · TN ${tn}` : ''}
            </button>
          );
        })}
      </div>

      {/* Modifiers are reference, not instruction: the Difficulty below already
          counts them, and the app pre-selects the best Solution. Collapsed, so
          "Roll 2d20" stays on the first screen of a phone instead of a
          thousand pixels down a list of rules text. */}
      {modRows > 0 && (
        <button
          onClick={() => setModsOpen(!modsOpen)}
          aria-expanded={modsOpen}
          className="w-full flex items-center gap-2 border border-[#14FF00]/40 px-2 py-2 text-left text-xs hover:bg-[#14FF00]/10"
        >
          <span className="font-bold">MODIFIERS</span>
          <span className="flex-1 opacity-70 normal-case">
            {modsOpen ? 'Tap to hide' : `${modRows} that could apply — the Difficulty already counts them`}
          </span>
          <ChevronDown size={14} className={`shrink-0 transition-transform ${modsOpen ? '' : '-rotate-90'}`} />
        </button>
      )}

      {modsOpen && perkMods.labels.length > 0 && (
        <div>
          <div className="text-xs font-bold mb-1">PERKS (tap to override):</div>
          <button
            onClick={() => setPerkModsOff(!perkModsOff)}
            className={`block w-full text-left text-xs normal-case border p-1.5 mb-1 ${!perkModsOff ? 'bg-cyan-400/20 border-cyan-400 text-cyan-400' : 'border-cyan-400/30 line-through opacity-50'}`}
          >
            <span className="font-bold">[{perkMods.delta > 0 ? '+' : ''}{perkMods.delta}]</span> {perkMods.labels.join(' • ')}
          </button>
        </div>
      )}

      {modsOpen && (repDelta !== 0 || autoMods.length > 0) && (
        <div>
          <div className="text-xs font-bold mb-1">AUTO-DETECTED (tap to override):</div>
          {repDelta !== 0 && (
            <button
              onClick={() => setRepApplied(!repApplied)}
              className={`block w-full text-left text-xs normal-case border p-1.5 mb-1 ${repApplied ? 'bg-[#14FF00]/20 border-[#14FF00]' : 'border-[#14FF00]/30 line-through opacity-50'}`}
            >
              <span className={repDelta > 0 ? 'text-red-400' : 'text-[#14FF00]'}>[{repDelta > 0 ? '+' : '-'}1]</span>{' '}
              Settlement Reputation: {sector?.reputation}
            </button>
          )}
          {autoMods.map((m, i) => {
            const off = autoModsOff.includes(i);
            return (
              <button
                key={i}
                onClick={() => setAutoModsOff(off ? autoModsOff.filter(x => x !== i) : [...autoModsOff, i])}
                className={`block w-full text-left text-xs normal-case border p-1.5 mb-1 ${!off ? 'bg-[#14FF00]/20 border-[#14FF00]' : 'border-[#14FF00]/30 line-through opacity-50'}`}
              >
                <span className="text-red-400">[+{m.delta}]</span> {m.label}
              </button>
            );
          })}
        </div>
      )}

      {modsOpen && action.modifiers.length > 0 && (
        <div>
          <div className="text-xs font-bold mb-1">MODIFIERS (toggle those that apply):</div>
          {action.modifiers
            .filter(m => !m.skill || m.skill === solution?.skill)
            .map((m) => {
              const realIndex = action.modifiers.indexOf(m);
              const active = activeModifiers.includes(realIndex);
              return (
                <button
                  key={realIndex}
                  onClick={() => setActiveModifiers(active ? activeModifiers.filter(i => i !== realIndex) : [...activeModifiers, realIndex])}
                  className={`block w-full text-left text-xs normal-case border p-1.5 mb-1 ${active ? 'bg-[#14FF00]/20 border-[#14FF00]' : 'border-[#14FF00]/30 hover:border-[#14FF00]/60'}`}
                >
                  <span className={m.direction === '+' ? 'text-red-400' : 'text-[#14FF00]'}>[{m.direction}1]</span> {m.text}
                </button>
              );
            })}
        </div>
      )}

      {/* Mod & Repair: pick the item BEFORE rolling, so a failed roll has a
          target to Break (pg.132). */}
      {action.name === 'Modify and Repair Gear' && (
        <div className="border border-amber-400/60 p-2 space-y-1">
          <div className="text-xs font-bold text-amber-400">CHOOSE AN ITEM TO WORK ON:</div>
          {gear.filter(g => ['Weapon', 'Armor', 'Equipment'].includes(g.type)).map(item => (
            <button
              key={item.id}
              onClick={() => setWorkItemId(item.id)}
              className={`block w-full text-left text-xs normal-case border p-1.5 ${workItemId === item.id ? 'bg-amber-400/20 border-amber-400' : 'border-amber-400/30'}`}
            >
              {item.name}{item.condition ? ` [${item.condition.split(',')[0]}]` : ''}{item.mods?.length ? ` {${item.mods.join(', ')}}` : ''}
            </button>
          ))}
          {gear.filter(g => ['Weapon', 'Armor', 'Equipment'].includes(g.type)).length === 0 && (
            <div className="text-xs normal-case opacity-60">No modifiable gear.</div>
          )}
        </div>
      )}

      <div className="flex justify-between items-center text-sm border-y border-[#14FF00]/40 py-2">
        <span>
          DIFFICULTY: <span className="text-white font-bold text-lg">{difficulty}</span>
          <span className="block text-[10px] normal-case opacity-70">successes you need — higher is harder</span>
        </span>
        <TryYourLuck checked={tryLuck} onChange={setTryLuck} />
      </div>

      <div className="flex gap-2">
        <button onClick={onDone} className="flex-1 border border-[#14FF00] p-2 hover:bg-[#14FF00] hover:text-black">Cancel</button>
        <button
          onClick={roll}
          data-bot="roll-go"
          data-bot-difficulty={difficulty}
          data-bot-tn={solution?.attribute && solution.attribute !== 'Special'
            ? special[ATTR_KEY_MAP[solution.attribute]] + (skills.find(k => k.name === solution.skill)?.rank ?? 0)
            : ''}
          disabled={action.name === 'Modify and Repair Gear' && !workItemId}
          className="flex-1 border-2 border-[#14FF00] p-2 font-bold bg-black hover:bg-[#14FF00] hover:text-black disabled:opacity-30 animate-pulse flex items-center justify-center gap-2"
        >
          <Dices size={16} /> {action.name === 'Modify and Repair Gear' && !workItemId ? 'Pick an item first' : 'Roll 2d20'}
        </button>
      </div>
    </div>
  );
}

// =================================================================
// ROUND TAB — the guided Travel → Encounter → Action → Journal loop
// =================================================================
export default function RoundTab() {
  const {
    round, day, stage, inDanger, currentEncounter, currentSector, sectorData,
    supplies, hp, luck, xp, mainQuest, scavengedThisRound, sideQuests, journalEntries,
    setStage, setDanger, setEncounter, completeRound, setCurrentSector,
    updateSectorData, updateSupplies, updateRads, updateLuck, updateXp,
    appendJournal, setMainQuest, level, setSideQuestStatus,
    startCombat, setCombatState, updateCaps, addGear, combatActive, perks,
    encounterFoes, encounterExtras, encounterDanger, setEncounterScene, markActionTaken
  } = useGameState();
  const { showAlert } = useUIState();

  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [activeAction, setActiveAction] = useState<GameAction | null>(null);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [levelAtOpen, setLevelAtOpen] = useState(0);
  const [journalDraft, setJournalDraft] = useState('');
  // The scene (foes, notes, danger verdict) lives in the store so it survives a
  // reload mid-encounter — this is an installed PWA and people close it.
  const extras = encounterExtras;
  const setExtras = (v: string[]) => setEncounterScene({ extras: v });
  const setEncounterFoes = (v: FoeTemplate[] | ((prev: FoeTemplate[]) => FoeTemplate[])) =>
    setEncounterScene({ foes: typeof v === 'function' ? v(useGameState.getState().encounterFoes as FoeTemplate[]) : v });
  /** Encounter "Add to scene" GM-tools menu open state. */
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false);
  /** Player override of the auto-detected danger verdict (null = use auto). */
  const [dangerOverride, setDangerOverride] = useState<boolean | null>(null);
  /** Action mode to preselect when combat opens (Fight / Talk Down / …). */
  const [initialCombatAction, setInitialCombatAction] = useState<PlayerCombatAction>('Oppose');
  /** d20 that produced the current (non-blocker) encounter, for Play the Odds. */
  const [encounterRoll, setEncounterRoll] = useState(1);
  /** Play the Odds: the previewed (adjusted) roll while nudging, else null. */
  const [poddsRoll, setPoddsRoll] = useState<number | null>(null);
  /** Which ending's Epilogue is open (null = not ending the story). */
  const [epilogueKind, setEpilogueKind] = useState<EpilogueKind | null>(null);
  /** A Clear Blocker result of 21+ — the player must choose how it resolves. */
  const [blockerOutcome, setBlockerOutcome] = useState<{ name: string; effect: string; forcedWin: boolean; die?: number; total?: number } | null>(null);
  // The Clear Blocker roll itself (pg.151), kept apart from the outcome card:
  // on a "New Blocker" result there is no card, so neither the player nor a
  // checker could see what was rolled.
  const [blockerRoll, setBlockerRoll] = useState<{ name: string; die?: number; total?: number } | null>(null);
  /** "End your story" disclosure — kept collapsed so it is never a misclick. */
  const [endMenuOpen, setEndMenuOpen] = useState(false);
  const navigate = useNavigate();

  const sector = sectorData[currentSector];
  const isSettlement = !!sector?.isSettlement;
  const atBlocker = mainQuest?.blockerLocation === currentSector;
  const isIrradiated = (square: number) =>
    !!sectorData[square]?.truths?.some(t => t.startsWith('Irradiated'));
  /** Irradiated location (pg.111): 1 Rad after completing any Safe Action. */
  const chargeIrradiatedSafeAction = () => {
    if (isIrradiated(currentSector)) {
      updateRads(1);
      sfx.geiger(3);
      appendJournal('The irradiated ground gnaws at you. (+1 Rad)');
    }
  };

  const adjacentSquares = useMemo(
    () => Array.from({ length: 25 }, (_, i) => i + 1).filter(n => isAdjacent(currentSector, n) && !IMPASSABLE.includes(n)),
    [currentSector]
  );

  // ---------- LOCATION GENERATION (on demand) ----------
  // The book regularly says "Generate a Settlement…" (Restricted Area,
  // Politics, Captured…). This writes a full location onto any square —
  // generating unexplored squares or converting explored ones.
  const generateLocationAt = (square: number, type: 'settlement' | 'wasteland') => {
    const isSettlement = type === 'settlement';
    const existing = sectorData[square];
    const icon = rollIcon();
    const truth = isSettlement ? rollSettlementTruth() : rollWastelandTruth();
    const faction = isSettlement ? rollFaction() : undefined;
    const reputation = isSettlement ? rollSettlementReputation() : undefined;
    updateSectorData(square, {
      explored: true,
      scavengeAvailable: existing?.scavengeAvailable ?? true,
      isSettlement,
      icon,
      truths: [truth],
      faction,
      reputation
    });
    const verb = existing?.explored ? 'Converted' : 'Generated';
    appendJournal(`${verb} Square ${square}: ${isSettlement ? `Settlement (${faction}, Reputation: ${reputation})` : 'Wasteland'} — Icon: ${icon}\nTruth: ${truth}`);
  };

  // ---------- TRAVEL ----------
  const settlementNear = (target: number, distance: number) =>
    Object.entries(sectorData).some(([num, info]) => {
      if (!info.isSettlement) return false;
      const n = Number(num);
      const dist = Math.abs(Math.floor((n - 1) / 5) - Math.floor((target - 1) / 5)) + Math.abs(((n - 1) % 5) - ((target - 1) % 5));
      return dist <= distance;
    });

  const handleTravel = (target?: number) => {
    const destination = target ?? selectedSquare;
    if (!destination) return;
    // Irradiated location (pg.111): suffer 1 Rad when Traveling OUT of one.
    if (isIrradiated(currentSector)) {
      updateRads(1);
      sfx.geiger(4);
      appendJournal('Leaving the irradiated ground costs you. (+1 Rad)');
    }
    // Cost: 1 Supply, or lose 2 HP if you cannot pay (pg.108).
    if (supplies >= 1) {
      updateSupplies(-1);
    } else {
      const inj = sufferDamage(2);
      appendJournal(`No supplies for the road — the hunger takes its toll. (-2 HP)${inj ? ` INJURY: ${inj}` : ''}`);
    }
    // Hunter (pg.154): you forage as you go.
    const foraged = perkTravelSupplies(perks);
    if (foraged > 0) {
      updateSupplies(foraged);
      appendJournal(`Hunter: foraged ${foraged} Supply on the road.`);
    }
    setCurrentSector(destination);

    const info = sectorData[destination];
    let travelNote = `Round ${round}: Traveled to Square ${destination}.`;

    if (!info?.explored) {
      // Generate the location: Inhabitants → Faction → Icon → Truth (pg.110-111).
      const inhabitants = resolveInhabitants(
        rollInhabitants(),
        settlementNear(destination, 2),
        settlementNear(destination, 1)
      );
      const newIsSettlement = inhabitants === 'settlement';
      const icon = rollIcon();
      const truth = newIsSettlement ? rollSettlementTruth() : rollWastelandTruth();
      const faction = newIsSettlement ? rollFaction() : undefined;
      const reputation = newIsSettlement ? rollSettlementReputation() : undefined;
      updateSectorData(destination, {
        explored: true,
        scavengeAvailable: true,
        isSettlement: newIsSettlement,
        icon,
        truths: [truth],
        faction,
        reputation
      });
      travelNote += `\nDiscovered: ${newIsSettlement ? `a Settlement (${faction}, Reputation: ${reputation})` : 'open Wasteland'} — Icon: ${icon}\nTruth: ${truth}`;
      if (truth.startsWith('Irradiated')) {
        updateRads(1);
        sfx.geiger(4);
        travelNote += '\nThe land sears with radiation. (+1 RAD)';
      }
    } else if (info.truths?.some(t => t.startsWith('Irradiated'))) {
      updateRads(1);
      sfx.geiger(4);
      travelNote += '\nTraveling through irradiated ground. (+1 RAD)';
    }

    // Mobile Blocker (pg.75): if you travel anywhere else, on a d20 of 5 or
    // lower the Blocker Location shifts to an adjacent unexplored square.
    if (mainQuest?.blocker === 'Mobile' && mainQuest.blockerLocation && destination !== mainQuest.blockerLocation) {
      if (Math.floor(Math.random() * 20) + 1 <= 5) {
        const candidates = Array.from({ length: 25 }, (_, i) => i + 1).filter(n =>
          isAdjacent(mainQuest.blockerLocation!, n) && !IMPASSABLE.includes(n) && !sectorData[n]?.explored);
        if (candidates.length > 0) {
          const next = candidates[Math.floor(Math.random() * candidates.length)];
          setMainQuest({ ...mainQuest, blockerLocation: next });
          travelNote += `\nYour quarry has MOVED — the Blocker is now at Square ${next}!`;
        }
      }
    }

    // Hunted Blocker (pg.75): each Travel, roll vs a shrinking threshold; on a
    // hit the Hunter appears in your next Encounter, and the threshold resets.
    if (mainQuest?.blocker === 'Hunted') {
      const threshold = mainQuest.hunterThreshold ?? 19;
      const pursuit = Math.floor(Math.random() * 20) + 1;
      if (pursuit >= threshold) {
        setMainQuest({ ...mainQuest, hunterThreshold: 19 });
        travelNote += `\nPursuit roll ${pursuit} (needed ${threshold}+): YOUR HUNTER ARRIVES — they appear during the next Encounter!`;
      } else {
        setMainQuest({ ...mainQuest, hunterThreshold: Math.max(10, threshold - 1) });
        travelNote += `\nPursuit roll ${pursuit} (needed ${threshold}+): you stay ahead of your Hunter… for now.`;
      }
    }

    appendJournal(travelNote);
    setSelectedSquare(null);
    setEncounter(null);
    setStage('encounter');
  };

  // ---------- ENCOUNTER ----------
  const generateEncounter = (): EncounterInfo => {
    if (atBlocker && mainQuest) {
      return {
        type: 'blocker',
        title: `MAIN QUEST BLOCKER: ${mainQuest.blocker}`,
        description: `${mainQuest.blockerDesc ?? ''}\n\nTie this encounter to your Blocker — once you have dealt with it, take the Clear Main Quest Blocker action.`,
        question: 'How does the Blocker manifest here, and what will it cost you to get past it?'
      };
    }
    // Roll the d20 explicitly and remember it so Play the Odds can adjust it.
    const r = Math.floor(Math.random() * 20) + 1;
    setEncounterRoll(r);
    return encounterInfoFromRoll(r);
  };

  /** Builds the EncounterInfo for a specific d20 result on the current
   *  (settlement/wasteland) encounter table. */
  const encounterInfoFromRoll = (r: number): EncounterInfo => {
    const enc = encounterAt(isSettlement, r);
    return {
      type: isSettlement ? 'settlement' : 'wasteland',
      title: enc.name,
      description: enc.description,
      question: enc.question
    };
  };

  // Reads the encounter's own text and generates everything it references:
  // foes (by faction), Dangerous NPCs, NPCs (+1 XP), Side Quests, Chems. As it
  // generates, it records each token's concrete value so the encounter reads
  // with real names ("A Raiders war-band…") instead of raw [FACTION]/[NPC]/[FOE]
  // placeholders. Returns the resolved encounter (title/description substituted).
  const autoPopulate = (enc: EncounterInfo): EncounterInfo => {
    const text = `${enc.title} ${enc.description}`.toUpperCase();
    const newExtras: string[] = [];
    let foes: FoeTemplate[] = [];
    let threat = enc.type === 'blocker';
    const journalLines: string[] = [];
    // token regex → concrete replacement text.
    const repl: { token: RegExp; value: string }[] = [];

    const spawnFoes = (type?: FoeType, tokenRe?: RegExp) => {
      const gen = generateFoeEncounter(type);
      const parsed = gen.scenarios.flatMap(parseFoesFromScenario);
      const list = parsed.length ? parsed : [getRandomFoe()];
      foes = [...foes, ...list];
      const line = `Foes (${gen.foeType}): ${gen.scenarios.join(' ')}`;
      newExtras.push(line);
      journalLines.push(line);
      threat = true;
      if (tokenRe) repl.push({ token: tokenRe, value: [...new Set(list.map(f => f.name))].join(' & ') });
    };

    if (/\[RAIDER/.test(text)) spawnFoes('Raiders', /\[RAIDERS?\]/gi);
    if (/\[CREATURE/.test(text)) spawnFoes('Creature', /\[CREATURES?\]/gi);
    if (/\[SUPER MUTANT/.test(text)) spawnFoes('Super Mutants', /\[SUPER MUTANTS?\]/gi);
    if (/\[ROBOT/.test(text)) spawnFoes('Robots', /\[ROBOTS?\]/gi);
    if (/\[FOE/.test(text)) spawnFoes(undefined, /\[FOES?\]/gi);

    if (/\[FACTION/.test(text)) {
      const fac = rollFaction();
      repl.push({ token: /\[FACTIONS?\]/gi, value: fac });
      // A named faction in an encounter (e.g. a Siege) means a fight — generate
      // its forces so Fight has real combatants and the scene is In Danger.
      spawnFoes();
      journalLines.push(`Faction involved: ${fac}.`);
    }

    if (/\[DANGEROUS NPC/.test(text)) {
      const dnpc = generateDangerousNpc();
      const line = `Dangerous NPC: ${dnpc.name} (Threat ${dnpc.threat}) — ${dnpc.weapons} Special: ${dnpc.ability.name} [${dnpc.ability.faction}]`;
      newExtras.push(line);
      journalLines.push(line);
      repl.push({ token: /\[DANGEROUS NPCS?\]/gi, value: dnpc.name });
      threat = true;
    }
    if (/\[NPC\]/.test(text)) {
      const npc = generateFullNpc();
      useGameState.getState().addNpc({
        name: npc.name,
        description: `${npc.age} ${npc.demeanor} ${npc.profession} (${npc.faction}) — ${npc.features.join('; ')} | Truth: ${npc.truth}`,
        location: currentSector
      });
      const line = `NPC: ${npc.name} — ${npc.age} ${npc.demeanor} ${npc.profession} (${npc.faction}). (+1 XP)`;
      newExtras.push(line);
      journalLines.push(line);
      repl.push({ token: /\[NPC\]/gi, value: npc.name });
    }
    if (/\[SIDE ?QUEST\]/.test(text)) {
      const quest = generateSideQuest(currentSector);
      useGameState.getState().addSideQuest({
        goalType: quest.goalType, goal: quest.goal, questions: quest.questions,
        reward: quest.rewardName, rewardDesc: quest.rewardDescription,
        location: quest.location, status: 'Active'
      });
      const line = `New Side Quest [${quest.goalType}]: ${quest.goal} (Sq.${quest.location}, Reward: ${quest.rewardName})`;
      newExtras.push(line);
      journalLines.push(line);
      repl.push({ token: /\[SIDE ?QUESTS?\]/gi, value: 'new Side Quest' });
    }
    if (/\[CHEM\]/.test(text)) {
      const chems = rollChems();
      chems.forEach(c => useGameState.getState().addGear(c));
      const chem = chems[0];
      const line = `Found ${chems.length > 1 ? 'Chems' : 'a Chem'}: ${chems.map(c => c.name).join(', ')}.`;
      newExtras.push(line);
      journalLines.push(line);
      repl.push({ token: /\[CHEMS?\]/gi, value: chem.name });
    }

    setExtras(newExtras);
    setEncounterFoes(foes);
    setEncounterScene({ danger: threat });
    if (journalLines.length > 0) appendJournal(journalLines.join('\n'));

    // Substitute the recorded tokens (fixing the indefinite article in front of
    // each), then strip any leftover bracket token down to a plain word.
    const resolve = (text: string) =>
      renderTokens(text, repl.map(r => ({ pattern: r.token, value: r.value })));
    return { ...enc, title: resolve(enc.title), description: resolve(enc.description) };
  };

  // Auto-generate the Encounter when its stage begins (effect, not render,
  // so StrictMode double-rendering can't journal it twice).
  useEffect(() => {
    if (stage === 'encounter' && !currentEncounter) {
      const enc = generateEncounter();
      const resolved = autoPopulate(enc);
      setEncounter(resolved);
      appendJournal(`Encounter — ${resolved.title}: ${resolved.description}`);
      setDangerOverride(null);
      setSceneMenuOpen(false);
      setPoddsRoll(null);
      // Irradiated location (pg.111): suffer 1 Rad when an Encounter starts here.
      if (isIrradiated(currentSector)) {
        updateRads(1);
        sfx.geiger(4);
        appendJournal('The encounter begins under a haze of radiation. (+1 Rad)');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, currentEncounter]);

  // Play the Odds (pg.94): after rolling on a table, spend 1 LP to adjust the
  // result by up to your Luck Attribute. Here it nudges the Encounter roll —
  // enter a preview, step within ±Luck, then Apply (only spends the LP if the
  // result actually changed).
  const playTheOdds = () => {
    if (luck < 1 || poddsRoll !== null) return;
    setPoddsRoll(encounterRoll);
  };
  const luckAttr = () => useGameState.getState().special.L;
  const adjustPodds = (delta: number) => {
    if (poddsRoll === null) return;
    const lim = luckAttr();
    const next = Math.max(1, Math.min(20, poddsRoll + delta));
    // Bound the total shift to at most the Luck Attribute (pg.94).
    if (Math.abs(next - encounterRoll) > lim) return;
    setPoddsRoll(next);
  };
  const applyPodds = () => {
    if (poddsRoll === null) return;
    if (poddsRoll !== encounterRoll) {
      if (luck < 1) { setPoddsRoll(null); return; }
      updateLuck(-1);
      const enc = encounterInfoFromRoll(poddsRoll);
      const resolved = autoPopulate(enc);
      setEncounter(resolved);
      appendJournal(`Played the Odds (1 LP): shifted the Encounter roll ${encounterRoll} → ${poddsRoll} — ${resolved.title}`);
      setEncounterRoll(poddsRoll);
      setDangerOverride(null);
    }
    setPoddsRoll(null);
  };

  const addFoes = () => {
    const foes = generateFoeEncounter();
    const text = `Foes (${foes.foeType}): ${foes.scenarios.join(' ')}`;
    setExtras([...extras, text]);
    appendJournal(text);
    // Turn the scenario text into real combatants (fallback: one random foe).
    const parsed = foes.scenarios.flatMap(parseFoesFromScenario);
    setEncounterFoes([...encounterFoes, ...(parsed.length > 0 ? parsed : [getRandomFoe()])]);
  };

  const beginCombat = () => {
    const foes = encounterFoes.length > 0 ? encounterFoes : [getRandomFoe()];
    startCombat(foes);
    const state = rollCombatStateEntry();
    setCombatState(`${state.name}: ${state.description}`);
    setDanger(true);
    setEncounterFoes([]);
    appendJournal(`Combat begins! (${foes.map(f => f.name).join(', ')}) — Combat State: ${state.name}`);
  };

  /** Enter combat with a specific action mode preselected (Fight / Talk Down /
   *  Outwit / Flee / Slaughter) so danger is always resolved by the real engine
   *  with the book's success/failure consequences. */
  const startCombatWithMode = (mode: PlayerCombatAction) => {
    // Irradiated location (pg.111): finishing the Encounter (here, by entering
    // combat from it) costs 1 Rad.
    if (stage === 'encounter' && isIrradiated(currentSector)) {
      updateRads(1);
      sfx.geiger(4);
      appendJournal('The encounter closes in irradiated air. (+1 Rad)');
    }
    setInitialCombatAction(mode);
    beginCombat();
  };

  const addNpcToScene = () => {
    const npc = generateFullNpc();
    useGameState.getState().addNpc({
      name: npc.name,
      description: `${npc.age} ${npc.demeanor} ${npc.profession} (${npc.faction}) — ${npc.features.join('; ')} | Truth: ${npc.truth}`,
      location: currentSector
    });
    const text = `NPC: ${npc.name} — ${npc.age} ${npc.demeanor} ${npc.profession} (${npc.faction}). Features: ${npc.features.join('; ')}. (+1 XP for a new face)`;
    setExtras([...extras, text]);
    appendJournal(text);
  };

  const addDangerousNpc = () => {
    const dnpc = generateDangerousNpc();
    const text = `Dangerous NPC: ${dnpc.name} (Threat ${dnpc.threat}) — ${dnpc.weapons} Special: ${dnpc.ability.name} [${dnpc.ability.faction}]`;
    setExtras([...extras, text]);
    appendJournal(text);
  };

  const proceedToAction = (danger: boolean) => {
    // Irradiated location (pg.111): suffer 1 Rad when the Encounter finishes.
    if (isIrradiated(currentSector)) {
      updateRads(1);
      sfx.geiger(4);
      appendJournal('You push on through the radiation. (+1 Rad)');
    }
    setDanger(danger);
    setExtras([]);
    setStage('action');
  };

  // ---------- ACTION ----------
  const clearBlocker = () => {
    if (!mainQuest) return;
    chargeIrradiatedSafeAction();
    markActionTaken('Clear Main Quest Blocker');
    const result = rollClearBlocker(level);
    setBlockerRoll({ name: result.name, die: result.die, total: result.total });
    if (result.name === 'New Blocker') {
      const newBlocker = rollMainQuestBlocker();
      const newLocation = newBlocker.name === 'Unknown Location'
        ? null
        : EDGE_SQUARES[Math.floor(Math.random() * EDGE_SQUARES.length)];
      setMainQuest({
        ...mainQuest,
        blocker: newBlocker.name,
        blockerDesc: newBlocker.description,
        blockerLocation: newLocation
      });
      updateXp(1);
      updateLuck(2);
      appendJournal(`Cleared the Blocker! But the road goes on — NEW BLOCKER: ${newBlocker.name}${newLocation ? ` at Square ${newLocation}` : ' (location unknown)'}. (+1 XP, +2 Luck)`);
      showAlert(`Rolled d20 ${result.die} + Level ${level} = ${result.total} — New Blocker. Blocker cleared! A new Blocker appears: ${newBlocker.name}. (+1 XP, +2 Luck Points)`);
    } else {
      // 21+ (pg.151): the roll offers a genuine choice — take a new Blocker and
      // keep going, or end the Quest here at the cost the result names. From
      // Redemption (42+) upward there is no new-Blocker option: you have won.
      const forcedWin = ['Redemption', 'Reunion', 'Unexpected Reward', 'True Victory'].includes(result.name);
      appendJournal(`CLEAR BLOCKER — ${result.name}: ${result.effect}`);
      setBlockerOutcome({ name: result.name, effect: result.effect, forcedWin, die: result.die, total: result.total });
    }
  };

  /** Take a fresh Blocker instead of resolving the Quest (pg.151). */
  const takeNewBlocker = () => {
    if (!mainQuest) return;
    const nb = rollMainQuestBlocker();
    const loc = nb.name === 'Unknown Location' ? null : EDGE_SQUARES[Math.floor(Math.random() * EDGE_SQUARES.length)];
    setMainQuest({ ...mainQuest, blocker: nb.name, blockerDesc: nb.description, blockerLocation: loc });
    updateXp(1);
    updateLuck(2);
    appendJournal(`You press on — NEW BLOCKER: ${nb.name}${loc ? ` at Square ${loc}` : ' (location unknown)'}. (+1 XP, +2 Luck)`);
    setBlockerOutcome(null);
  };

  /** Resolve the Main Quest from a Clear Blocker result and write the Epilogue. */
  const resolveQuestFromBlocker = (name: string, effect: string, won: boolean) => {
    if (!mainQuest) return;
    setMainQuest({ ...mainQuest, status: won ? 'Completed' : 'Abandoned' });
    if (won) updateXp(3);
    appendJournal(`MAIN QUEST ${won ? 'COMPLETE' : 'ABANDONED'} — ${name}: ${effect}${won ? ' (+3 XP)' : ''}`);
    setBlockerOutcome(null);
    setEpilogueKind(won ? 'quest' : 'settle');
  };

  const completeMainQuest = () => {
    if (!mainQuest) return;
    setMainQuest({ ...mainQuest, status: 'Completed' });
    updateXp(3);
    appendJournal('MAIN QUEST COMPLETE! (+3 XP) — your story reaches its end.');
    setEndMenuOpen(false);
    setEpilogueKind('quest');
  };

  // Ending three of three (pg.142): "simply deciding to settle down". A story
  // you end on purpose beats one that fizzles out.
  const settleDown = () => {
    appendJournal('You stop wandering. This is where the road ends — by choice.');
    setEndMenuOpen(false);
    setEpilogueKind('settle');
  };

  // Unknown Location Blocker (pg.74): you cannot travel to a Blocker you cannot
  // find. The book's way out is to trade a Side Quest reward for the missing
  // information, then re-roll the Blocker (re-rolling further Unknown Location
  // results) and generate a real Blocker Location.
  const tradeRewardForInformation = (index: number) => {
    if (!mainQuest) return;
    chargeIrradiatedSafeAction();
    const quest = sideQuests[index];
    setSideQuestStatus(index, 'Completed');
    updateXp(1);
    updateLuck(1);
    let blocker = rollMainQuestBlocker();
    for (let guard = 0; blocker.name === 'Unknown Location' && guard < 20; guard++) {
      blocker = rollMainQuestBlocker();
    }
    const location = EDGE_SQUARES[Math.floor(Math.random() * EDGE_SQUARES.length)];
    setMainQuest({
      ...mainQuest,
      blocker: blocker.name,
      blockerDesc: blocker.description,
      blockerLocation: location
    });
    appendJournal(
      `SIDE QUEST COMPLETE [${quest.goalType}]: ${quest.goal}\n` +
      `You took the information instead of the reward. At last you know where to go — ` +
      `your Blocker is ${blocker.name}, at Square ${location}. (+1 XP, +1 Luck Point)`
    );
    showAlert(`You know where to go now.\n\nBlocker: ${blocker.name} — Square ${location}.\n\n+1 XP, +1 Luck Point.`);
  };

  /** Applies a side quest reward to the character for real. */
  const applyQuestReward = (rewardName: string): string => {
    const pickBetter = (a: ReturnType<typeof rollWeapon>, b: ReturnType<typeof rollWeapon>) =>
      (a.value ?? 0) >= (b.value ?? 0) ? a : b;
    switch (rewardName) {
      case 'Caps': updateCaps(1); return '+1 Stack of Caps';
      case 'More Caps': updateCaps(2); return '+2 Stacks of Caps';
      case 'Even More Caps': updateCaps(3); return '+3 Stacks of Caps';
      case 'Fortune': updateCaps(5); return '+5 Stacks of Caps';
      case 'Ranged Weapon': {
        const w = pickBetter(rollWeapon('ranged'), rollWeapon('ranged'));
        addGear(w);
        return `Gained ${w.name}`;
      }
      case 'Melee Weapon': {
        const w = pickBetter(rollWeapon('melee'), rollWeapon('melee'));
        addGear(w);
        return `Gained ${w.name}`;
      }
      case 'Quality Weaponry': {
        const w = Math.random() < 0.5 ? rollWeapon('ranged') : rollWeapon('melee');
        w.condition = 'Pristine, pre-war, mastercrafted';
        w.name = `Pristine ${w.name}`;
        addGear(w);
        return `Gained ${w.name}`;
      }
      case 'Chems':
      case 'A Backpack full of Chems': {
        const count = rewardName === 'Chems' ? rollQuantity().amount : 5;
        const names: string[] = [];
        for (let i = 0; i < count; i++) {
          rollChems().forEach(chem => { addGear(chem); names.push(chem.name); });
        }
        return `Gained ${names.length} chems: ${names.join(', ')}`;
      }
      case 'Supplies': {
        const q = rollQuantity();
        updateSupplies(q.amount);
        return `+${q.amount} Supplies`;
      }
      case 'Training': {
        updateXp(1);
        return '+1 bonus XP (Training)';
      }
      case 'Armor': {
        const a = pickBetter(rollArmor(), rollArmor());
        addGear(a);
        return `Gained ${a.name}`;
      }
      case 'Pristine Armor': {
        const a = rollArmor();
        a.condition = 'Pristine, pre-war, mastercrafted';
        a.name = `Pristine ${a.name}`;
        addGear(a);
        return `Gained ${a.name}`;
      }
      case 'Power Armor': {
        addGear({
          id: `reward-${Date.now()}`,
          name: `${rollCondition().split(',')[0]} Power Armor`,
          type: 'Armor', quantity: 1, weight: 5, value: 5
        });
        return 'Gained Power Armor!';
      }
      case 'A Favour': {
        if (isSettlement && sector?.reputation) {
          const r = shiftReputation(sector.reputation as Reputation, 1);
          updateSectorData(currentSector, { reputation: r });
          return `Reputation rises again: ${r}`;
        }
        return 'A favour owed — call it in later';
      }
      case 'A Pact': {
        if (isSettlement && sector?.reputation) {
          const r = shiftReputation(sector.reputation as Reputation, 2);
          updateSectorData(currentSector, { reputation: r });
          return `A pact is sworn: ${r}`;
        }
        return 'A pact sworn — powerful friends now';
      }
      case 'Modifications': {
        const target = useGameState.getState().gear.find(g => g.equipped && (g.type === 'Weapon' || g.type === 'Armor'))
          ?? useGameState.getState().gear.find(g => g.type === 'Weapon' || g.type === 'Armor');
        if (target) {
          const mod = target.type === 'Armor' ? rollArmorMod() : rollWeaponMod();
          useGameState.setState(state => ({
            gear: state.gear.map(g => g.id === target.id
              ? { ...g, mods: [...(g.mods ?? []), mod.name], name: `${mod.name} ${g.name}` }
              : g)
          }));
          return `${target.name} gains ${mod.name}: ${mod.description}`;
        }
        return 'A free modification — visit the workbench';
      }
      case 'Information': {
        // Reveal adjacent unexplored locations as if travelled to.
        const revealed: string[] = [];
        Array.from({ length: 25 }, (_, i) => i + 1)
          .filter(n => isAdjacent(currentSector, n) && !IMPASSABLE.includes(n) && !sectorData[n]?.explored)
          .forEach(n => {
            const inhabitants = resolveInhabitants(rollInhabitants(), settlementNear(n, 2), settlementNear(n, 1));
            const newSettlement = inhabitants === 'settlement';
            updateSectorData(n, {
              explored: true, scavengeAvailable: true, isSettlement: newSettlement,
              icon: rollIcon(),
              truths: [newSettlement ? rollSettlementTruth() : rollWastelandTruth()],
              faction: newSettlement ? rollFaction() : undefined,
              reputation: newSettlement ? rollSettlementReputation() : undefined
            });
            revealed.push(`Sq.${n}`);
          });
        return revealed.length ? `Maps revealed: ${revealed.join(', ')}` : 'The information confirms what you already knew';
      }
      case 'Blocker Bypass': {
        if (mainQuest) {
          setMainQuest({ ...mainQuest, blockerDesc: `${mainQuest.blockerDesc ?? ''} [BYPASS EARNED: you may Clear this Blocker without overcoming it.]` });
        }
        return 'You hold the key past your Main Quest Blocker!';
      }
      case 'Nothing…': {
        addSideQuestForVanishedGiver();
        return 'The reward... never arrives. A new quest: hunt them down.';
      }
      default:
        return 'Reward noted in your journal.';
    }
  };

  const addSideQuestForVanishedGiver = () => {
    useGameState.getState().addSideQuest({
      goalType: 'Vengeance',
      goal: 'They stiffed you on the reward and vanished. Hunt them down.',
      questions: 'Where would they run? What will you do when you find them?',
      reward: 'Even More Caps',
      rewardDesc: 'Three Stacks of Caps — theirs, now yours.',
      location: Math.floor(Math.random() * 20) + 1,
      status: 'Active'
    });
  };

  // Reward renegotiation (pg.146): if the offered Reward doesn't fit the Goal,
  // spend a Luck Point to re-roll it, or attempt a CHA (Barter) diff-2 test.
  // One attempt per quest, either way.
  const renegotiateReward = (index: number, method: 'luck' | 'barter') => {
    const q = sideQuests[index];
    if (!q || q.status !== 'Active' || q.renegotiated) return;
    const applyNew = () => {
      const nr = rollQuestReward();
      useGameState.setState(s => ({
        sideQuests: s.sideQuests.map((sq, i) =>
          i === index ? { ...sq, reward: nr.name, rewardDesc: nr.description, renegotiated: true } : sq)
      }));
      appendJournal(`Renegotiated Side Quest reward → ${nr.name}: ${nr.description}`);
      showAlert(`New reward: ${nr.name}\n${nr.description}`);
    };
    if (method === 'luck') {
      if (luck < 1) return;
      updateLuck(-1);
      applyNew();
    } else {
      const { special, skills } = useGameState.getState();
      const outcome = runSkillTest(special, skills, { attribute: 'C', skillName: 'Barter', difficulty: 2 }, special.L);
      appendJournal(`Renegotiate (Barter, diff 2): rolled ${outcome.rolls.join(', ')} → ${outcome.passed ? 'SUCCESS' : 'FAILURE'}`);
      if (outcome.passed) {
        applyNew();
      } else {
        useGameState.setState(s => ({
          sideQuests: s.sideQuests.map((sq, i) => i === index ? { ...sq, renegotiated: true } : sq)
        }));
        showAlert('The NPC holds firm — the reward stands.');
      }
    }
  };

  // Complete Side Quest (pg.125): reward applied for real + 1 XP + 1 Luck
  // Point, and the settlement remembers your help (Reputation +1 step).
  const completeSideQuest = (index: number) => {
    chargeIrradiatedSafeAction();
    markActionTaken('Complete Side Quest');
    const quest = sideQuests[index];
    setSideQuestStatus(index, 'Completed');
    updateXp(1);
    updateLuck(1);
    const rewardNote = applyQuestReward(quest.reward);
    let repNote = '';
    if (isSettlement && sector?.reputation) {
      const newRep = shiftReputation(sector.reputation as Reputation, 1);
      if (newRep !== sector.reputation) {
        updateSectorData(currentSector, { reputation: newRep });
        repNote = ` The settlement's view of you improves: ${newRep}.`;
      }
    }
    appendJournal(`SIDE QUEST COMPLETE [${quest.goalType}]: ${quest.goal}\nReward — ${quest.reward}: ${rewardNote} (+1 XP, +1 Luck Point)${repNote}`);
    showAlert(`Side Quest complete!\n${rewardNote}\n+1 XP, +1 Luck Point.${repNote}`);
  };

  // Only show actions that make sense RIGHT NOW. The book's requirements are
  // applied as visibility, not as disabled noise.
  const effectiveMaxHp = Math.max(1, useGameState.getState().maxHp - useGameState.getState().rads);
  const availableActions = ACTIONS.filter(a => {
    if (a.category === 'reaction') return false;
    if (inDanger) return a.category === 'dangerous';
    if (a.category !== 'safe') return false;
    switch (a.name) {
      case 'Approach': return encounterFoes.length > 0;
      case 'Clear Main Quest Blocker': return false;  // dedicated button below
      case 'Complete Side Quest': return false;       // dedicated panel below
      case 'Trade': return isSettlement;
      case 'Scavenge': return !scavengedThisRound && (!isSettlement || sector?.reputation === 'Hostile');
      case 'Patch Up': return hp < effectiveMaxHp || useGameState.getState().injuries.length > 0;
      case 'Rest': return hp < effectiveMaxHp;
      case 'Meet': return useGameState.getState().npcs.some(n => n.location === currentSector);
      case 'Level Up': return xp >= 1;
      default: return true;
    }
  });

  // Open threads + prompts you have not written to yet. Surfaced at the top of
  // each Round so a campaign picked up a week later still answers the only
  // question that matters: what was I doing?
  const openQuests = sideQuests
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => q.status === 'Active');
  const unanswered = openQuests.filter(({ q, i }) =>
    q.questions && !journalEntries.some(e => e.id === `sq-${i}` && e.answer.trim().length > 0)
  ).length;

  // ---------- JOURNAL ----------
  const finishRound = () => {
    const header = `\n=== Round ${round} — ${gameDate(day)} (Square ${currentSector}) ===`;
    const body = journalDraft.trim() || '(The Wasteland keeps its silence today.)';
    useGameState.setState(state => ({ journalText: state.journalText + `${header}\n${body}\n` }));
    setJournalDraft('');
    completeRound();
  };

  // The Director's recommendation, and the one handler that carries it out.
  const step = nextStep(useGameState.getState());
  const runStep = (d: DirectorStep) => {
    switch (d.kind) {
      case 'travel':
        if (d.square) { setSelectedSquare(d.square); setTimeout(() => handleTravel(d.square!), 0); }
        break;
      case 'proceed': proceedToAction(false); break;
      case 'fight': startCombatWithMode('Oppose'); break;
      case 'openAction': {
        const a = ACTIONS.find(x => x.name === d.action);
        if (a) setActiveAction(a);
        break;
      }
      case 'clearBlocker': clearBlocker(); break;
      case 'completeSideQuest':
        if (d.questIndex !== undefined) completeSideQuest(d.questIndex);
        break;
      case 'levelUp': setLevelAtOpen(useGameState.getState().level); setShowLevelUp(true); break;
      case 'goToJournal': setStage('journal'); break;
      case 'finishRound': finishRound(); break;
      case 'endStory': setEpilogueKind('quest'); break;
    }
  };

  // =================== RENDER ===================
  // A fight in progress takes over the Round page — resolved in place, no
  // tab-hop. On exit CombatView returns us to the right stage.
  if (combatActive) {
    return (
      <div className="flex flex-col gap-4 pb-8">
        <div className="border-b-2 border-[#14FF00] pb-2 flex justify-between items-baseline uppercase">
          <h2 className="text-xl font-bold tracking-widest">ROUND {round}</h2>
          <span className="text-sm opacity-70">Square {currentSector}</span>
        </div>
        <NextStep step={step} onGo={runStep} />
        <ScreenHint id="combat" />
        <CombatView onExit={(toStage) => setStage(toStage)} initialAction={initialCombatAction} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 uppercase pb-8">
      {/* Round header + stage tracker */}
      <div className="border-b-2 border-[#14FF00] pb-2">
        <div className="flex justify-between items-baseline">
          <h2 className="text-xl font-bold tracking-widest">ROUND {round}</h2>
          <span className="text-sm opacity-70">{gameDate(day)} • Square {currentSector}{isSettlement ? ' (Settlement)' : ''}</span>
        </div>
        {/* Coming back after a day away, nothing anywhere said the game had
            been kept — a beginner could not tell a saved game from a wiped
            one. It saves itself; this says so, once, where you land. */}
        <div className="text-[10px] normal-case opacity-60 mt-0.5">
          Saved automatically. You are {round === 1 ? 'on your first Round' : `${round} Rounds in`}; close the app whenever you like.
        </div>
        <div className="flex items-center gap-0.5 mt-2">
          {STAGES.map((s, i) => (
            <Fragment key={s.id}>
              <div className={`flex items-center justify-center gap-1 px-1 py-1 border text-[10px] min-w-0 ${stage === s.id ? 'flex-[1.3] bg-[#14FF00] text-black border-[#14FF00] font-bold' : 'flex-1 border-[#14FF00]/40 opacity-60'}`}>
                {stage === s.id && <s.icon size={11} className="shrink-0" />}
                <span className="truncate">{s.label}</span>
              </div>
              {i < STAGES.length - 1 && <ChevronRight size={10} className="opacity-40 shrink-0" />}
            </Fragment>
          ))}
        </div>
      </div>

      <NextStep step={step} onGo={runStep} />

      {/* ============ TRAVEL ============ */}
      {stage === 'travel' && (
        <div className="space-y-3">
          <ScreenHint id="round-travel" />
          {/* ---- Round 1: the briefing a brand-new player needs ---- */}
          {round === 1 ? (
            <div className="border-2 border-amber-400 p-3 space-y-2 bg-[#1a1405]">
              <div className="flex items-center gap-2 text-amber-400 font-bold">
                <Compass size={18} /> Your story begins
              </div>
              <div className="text-sm normal-case space-y-2">
                <p>
                  You are at Square {VAULT_SQUARE}, the Vault you just left. This tab is the whole game:
                  <span className="text-white"> Travel → Encounter → Action → Journal</span>, once per round,
                  for as long as your story lasts.
                </p>
                {mainQuest && (
                  <p>
                    <span className="text-amber-400 font-bold">Your quest:</span> {mainQuest.goal}
                    {mainQuest.goalDesc ? ` — ${mainQuest.goalDesc}` : ''}
                  </p>
                )}
                {mainQuest && (
                  <p>
                    <span className="text-amber-400 font-bold">In your way:</span> {mainQuest.blocker}
                    {mainQuest.blockerLocation
                      ? <> — waiting at <span className="text-white">Square {mainQuest.blockerLocation}</span>, marked <span className="text-red-500 font-bold">!</span> on the grid below. Work your way there.</>
                      : <> — and you do not yet know where. Finding out is the first half of your quest: complete a Side Quest and trade its reward for the information.</>}
                  </p>
                )}
                {/* This used to say "tap any square next to you, then Travel",
                    which competed with the Director's own, more specific first
                    move ("Travel to Square 12") directly above it. Two
                    instructions for one action is worse than either alone. */}
                <p className="text-amber-400">
                  Not sure where to start? Do what "Do this next" says at the top — it always
                  names the single best move and takes it for you.
                </p>
              </div>
              <button
                onClick={() => navigate('/codex')}
                className="w-full border border-amber-400 text-amber-400 p-2 min-h-11 text-xs uppercase hover:bg-amber-400 hover:text-black flex items-center justify-center gap-2"
              >
                <Book size={14} /> Read "Start Here" first (2 minutes)
              </button>
            </div>
          ) : (
            /* ---- Every other round: what is still open, so play sustains ---- */
            <div className="border border-[#14FF00]/50 p-3 space-y-2 bg-[#051a05]">
              <div className="text-xs font-bold flex items-center gap-2">
                <Compass size={14} /> Where you stand
              </div>
              <div className="text-xs normal-case space-y-1">
                {mainQuest && mainQuest.status !== 'Completed' && (
                  <div>
                    <span className="text-amber-400">Main Quest:</span> {mainQuest.goal} —{' '}
                    {mainQuest.blockerLocation
                      ? <>blocked by {mainQuest.blocker} at <span className="text-white">Square {mainQuest.blockerLocation}</span> <span className="text-red-500 font-bold">!</span></>
                      : <>blocked by {mainQuest.blocker} — location still unknown; trade a Side Quest reward for the information.</>}
                  </div>
                )}
                {openQuests.length > 0 ? (
                  <div>
                    <span className="text-amber-400">Open threads:</span>{' '}
                    {openQuests.map(({ q }) => `${q.goal.replace(/\.$/, '')} (Sq.${q.location})`).join(' • ')}
                  </div>
                ) : (
                  <div className="opacity-60">
                    No Side Quests open. Take one from Meet, or generate one in the Data tab — they are
                    what keeps a story from becoming a walking tour.
                  </div>
                )}
                {unanswered > 0 && (
                  <div className="text-amber-400">
                    {unanswered} prompt{unanswered === 1 ? '' : 's'} still unanswered — the Journal tab
                    lists them.
                  </div>
                )}
              </div>
              <div className="border-t border-[#14FF00]/30 pt-2 text-[11px] normal-case opacity-70 flex items-start gap-2">
                <HelpCircle size={13} className="shrink-0 mt-0.5" />
                <span>
                  Stuck for what happens next? Ask the <span className="text-[#14FF00]">Oracle</span> a
                  yes/no question, or roll the <span className="text-amber-400">Muse</span>
                  <Sparkles size={11} className="inline mx-0.5 text-amber-400" />
                  for two words to riff on. Both are free and always on screen.
                </span>
              </div>
            </div>
          )}
          <p className="text-sm normal-case opacity-80">
            Pick an adjacent location (no diagonals). Travel costs 1 Supply — with none, you lose 2 HP.
            You have {supplies} Supplies, {hp} HP.
          </p>
          <div className="grid grid-cols-5 gap-1 border-2 border-[#14FF00] p-1 bg-[#051a05] max-w-xs mx-auto">
            {Array.from({ length: 25 }, (_, i) => i + 1).map(num => {
              const info = sectorData[num];
              const impassable = IMPASSABLE.includes(num);
              const adjacent = adjacentSquares.includes(num);
              const isCurrent = num === currentSector;
              const isBlockerSq = mainQuest?.blockerLocation === num;
              return (
                <button
                  key={num}
                  disabled={impassable}
                  onClick={() => setSelectedSquare(num)}
                  data-bot="square"
                  data-bot-n={num}
                  data-bot-adjacent={String(adjacent)}
                  data-bot-explored={String(!!info?.explored)}
                  data-bot-current={String(isCurrent)}
                  className={`aspect-square flex flex-col items-center justify-center border text-[10px] relative
                    ${impassable ? 'opacity-20 bg-black' : 'cursor-pointer'}
                    ${isCurrent ? 'bg-[#14FF00] text-black font-bold' : ''}
                    ${selectedSquare === num ? 'bg-[#14FF00]/60 text-black font-bold' : ''}
                    ${adjacent && selectedSquare !== num ? 'border-[#14FF00] animate-pulse' : 'border-[#14FF00]/30'}
                    ${!info?.explored && !impassable ? 'border-dashed' : ''}`}
                >
                  {num === VAULT_SQUARE ? 'VAULT' : impassable ? 'X' : num}
                  {isBlockerSq && <span className="absolute top-0 right-0 text-red-500 font-bold">!</span>}
                  {sideQuests.some(q => q.status === 'Active' && q.location === num) && (
                    <span className="absolute top-0 left-0.5 text-amber-400 font-bold">?</span>
                  )}
                  {info?.isSettlement && <span className="text-[8px]">⌂</span>}
                </button>
              );
            })}
          </div>
          {/* "!" is explained in the text above; "X" never was. */}
          <p className="text-xs normal-case opacity-70 text-center mt-1">
            <span className="font-bold">X</span> = blocked by rubble, no way through ·{' '}
            <span className="font-bold text-red-500">!</span> = your Main Quest Blocker ·{' '}
            <span className="font-bold">VAULT</span> = where you started
          </p>
          {selectedSquare && (
            <div className="border border-[#14FF00] p-3 bg-[#051a05] space-y-2">
              <div className="text-sm">
                <span className="text-white font-bold">Square {selectedSquare}</span>
                {sectorData[selectedSquare]?.explored
                  ? <span className="opacity-70"> — {sectorData[selectedSquare]?.isSettlement ? `Settlement (${sectorData[selectedSquare]?.faction}, ${sectorData[selectedSquare]?.reputation})` : 'Wasteland'}, {sectorData[selectedSquare]?.icon}</span>
                  : <span className="opacity-70"> — UNEXPLORED</span>}
                {sectorData[selectedSquare]?.truths && sectorData[selectedSquare]!.truths!.length > 0 && (
                  <div className="text-xs opacity-60 normal-case mt-1">{sectorData[selectedSquare]!.truths!.join(' • ')}</div>
                )}
              </div>

              {adjacentSquares.includes(selectedSquare) && (
                <button onClick={() => handleTravel()} data-bot="travel-go" className="w-full border-2 border-[#14FF00] p-2 font-bold hover:bg-[#14FF00] hover:text-black">
                  Travel ({supplies >= 1 ? '-1 Supply' : '-2 HP!'})
                </button>
              )}

              {selectedSquare !== VAULT_SQUARE && (
                <div className="flex gap-1">
                  <button
                    onClick={() => generateLocationAt(selectedSquare, 'settlement')}
                    className="flex-1 border border-amber-400/70 text-amber-400 p-1.5 text-xs hover:bg-amber-400 hover:text-black"
                  >
                    {sectorData[selectedSquare]?.explored ? 'Convert to' : 'Generate'} Settlement ⌂
                  </button>
                  <button
                    onClick={() => generateLocationAt(selectedSquare, 'wasteland')}
                    className="flex-1 border border-amber-400/70 text-amber-400 p-1.5 text-xs hover:bg-amber-400 hover:text-black"
                  >
                    {sectorData[selectedSquare]?.explored ? 'Re-roll as' : 'Generate'} Wasteland
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============ ENCOUNTER ============ */}
      {stage === 'encounter' && !currentEncounter && (
        <div className="text-center opacity-60 animate-pulse p-8">GENERATING ENCOUNTER…</div>
      )}
      {stage === 'encounter' && currentEncounter && (() => {
        const enc = currentEncounter;
        const autoDanger = encounterDanger;
        const danger = dangerOverride ?? autoDanger;
        return (
          <div className="space-y-3">
            <ScreenHint id="round-encounter" />
            <div className={`border-2 p-3 space-y-2 ${enc.type === 'blocker' ? 'border-red-500' : 'border-[#14FF00]'} bg-[#051a05]`}>
              <h3 className={`font-bold ${enc.type === 'blocker' ? 'text-red-500' : 'text-white'}`}>{enc.title}</h3>
              <p className="text-sm normal-case opacity-90 whitespace-pre-line">{enc.description}</p>
              {enc.question && (
                <div className="border-t border-[#14FF00]/30 pt-2 space-y-1">
                  <p className="text-xs normal-case text-amber-400">Journal prompt: {enc.question}</p>
                  <AnswerBox
                    id={enc.type === 'blocker' ? `blocker-${currentSector}` : `enc-r${round}`}
                    type={enc.type === 'blocker' ? 'main' : 'encounter'}
                    question={enc.question}
                  />
                </div>
              )}
            </div>

            {extras.map((e, i) => (
              <div key={i} className="border border-[#14FF00]/60 p-2 text-xs normal-case bg-[#051a05]">{e}</div>
            ))}

            {/* ---- Auto danger verdict (one-tap override) ---- */}
            <div
              data-bot="danger-verdict"
              data-bot-danger={String(danger)}
              data-bot-auto={String(autoDanger)}
              className={`border-2 rounded-sm p-3 flex items-center gap-3 ${danger ? 'border-red-500 bg-[#1a0505]' : 'border-[#14FF00] bg-[#051a05]'}`}
            >
              {danger ? <AlertTriangle size={22} className="text-red-500 shrink-0" /> : <ShieldCheck size={22} className="text-[#14FF00] shrink-0" />}
              <div className="flex-1">
                <div className={`font-bold ${danger ? 'text-red-500' : 'text-[#14FF00]'}`}>
                  {danger ? 'YOU ARE IN DANGER' : 'LOOKS SAFE'}
                </div>
                <div className="text-[11px] normal-case opacity-70">
                  {danger
                    ? (autoDanger && dangerOverride === null ? 'Threats auto-detected in this scene.' : 'You judged this a threat.')
                    : 'No immediate threat detected.'}
                </div>
              </div>
              <button
                onClick={() => { setDangerOverride(!danger); setEncounterScene({ danger: !danger }); }}
                className={`shrink-0 border rounded-sm px-3 py-2 min-h-11 text-[10px] uppercase ${danger ? 'border-[#14FF00] text-[#14FF00] hover:bg-[#14FF00] hover:text-black' : 'border-red-500 text-red-500 hover:bg-red-500 hover:text-black'}`}
              >
                {danger ? "It's safe" : 'Dangerous'}
              </button>
            </div>

            {/* ---- Add to scene (GM tools, tucked away) ---- */}
            <div className="border border-[#14FF00]/40 rounded-sm">
              <button onClick={() => setSceneMenuOpen(!sceneMenuOpen)} className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold hover:bg-[#14FF00]/10">
                <span className="flex items-center gap-2"><PlusCircle size={14} /> Add to scene</span>
                <ChevronRight size={14} className={sceneMenuOpen ? 'rotate-90 transition-transform' : 'transition-transform'} />
              </button>
              {sceneMenuOpen && (
                <div className="grid grid-cols-2 gap-2 p-2 border-t border-[#14FF00]/30">
                  <button onClick={addFoes} className="border border-[#14FF00] rounded-sm p-2 text-xs hover:bg-[#14FF00] hover:text-black">Generate Foes</button>
                  <button onClick={addNpcToScene} className="border border-[#14FF00] rounded-sm p-2 text-xs hover:bg-[#14FF00] hover:text-black">Generate NPC (+1 XP)</button>
                  <button onClick={addDangerousNpc} className="border border-[#14FF00] rounded-sm p-2 text-xs hover:bg-[#14FF00] hover:text-black">Dangerous NPC</button>
                  <button onClick={playTheOdds} disabled={luck < 1 || enc.type === 'blocker' || poddsRoll !== null} className="border border-amber-400 text-amber-400 rounded-sm p-2 text-xs hover:bg-amber-400 hover:text-black disabled:opacity-30">Play the Odds (1 LP)</button>
                </div>
              )}
            </div>

            {/* ---- Play the Odds preview: nudge the encounter roll by up to Luck ---- */}
            {poddsRoll !== null && (
              <div className="border-2 border-amber-400 rounded-sm p-3 bg-[#1a1405] space-y-2">
                <div className="text-xs font-bold text-amber-400 flex items-center gap-2">
                  <Dices size={14} /> Play the Odds — shift up to {luckAttr()} (Luck)
                </div>
                <div className="flex items-center justify-center gap-3">
                  <button onClick={() => adjustPodds(-1)} className="border border-amber-400 text-amber-400 w-8 h-8 rounded-sm hover:bg-amber-400 hover:text-black">−</button>
                  <span className="text-white font-bold">roll {encounterRoll} → <span className="text-amber-400 text-lg">{poddsRoll}</span></span>
                  <button onClick={() => adjustPodds(1)} className="border border-amber-400 text-amber-400 w-8 h-8 rounded-sm hover:bg-amber-400 hover:text-black">+</button>
                </div>
                <div className="text-xs normal-case text-white border border-amber-400/40 rounded-sm p-2">
                  <span className="font-bold">{encounterInfoFromRoll(poddsRoll).title}</span>
                  <span className="opacity-70"> — {encounterInfoFromRoll(poddsRoll).description.slice(0, 90)}…</span>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setPoddsRoll(null)} className="flex-1 border border-[#14FF00] rounded-sm p-2 text-xs hover:bg-[#14FF00] hover:text-black">Cancel (no LP)</button>
                  <button onClick={applyPodds} disabled={poddsRoll !== encounterRoll && luck < 1} className="flex-1 border-2 border-amber-400 text-amber-400 rounded-sm p-2 text-xs font-bold hover:bg-amber-400 hover:text-black disabled:opacity-30">
                    {poddsRoll === encounterRoll ? 'Keep original' : 'Apply (1 LP)'}
                  </button>
                </div>
              </div>
            )}

            {/* ---- What do you do? ---- */}
            {danger ? (
              <div className="space-y-2">
                <button
                  onClick={() => startCombatWithMode('Oppose')}
                  data-bot="encounter-fight"
                  className="w-full border-2 border-red-500 text-red-500 rounded-sm p-3 font-bold hover:bg-red-500 hover:text-black animate-pulse flex items-center justify-center gap-2"
                >
                  <Swords size={18} /> Fight{encounterFoes.length > 0 ? ` — ${encounterFoes.map(f => f.name).join(', ')}` : ''}
                </button>
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={() => startCombatWithMode('De-escalate')} className="border border-[#14FF00] rounded-sm py-2 flex flex-col items-center gap-1 text-[10px] font-bold hover:bg-[#14FF00] hover:text-black">
                    <MessageCircle size={16} /> Talk Down
                  </button>
                  <button onClick={() => startCombatWithMode('Outwit')} className="border border-[#14FF00] rounded-sm py-2 flex flex-col items-center gap-1 text-[10px] font-bold hover:bg-[#14FF00] hover:text-black">
                    <Brain size={16} /> Outwit
                  </button>
                  <button onClick={() => startCombatWithMode('Retreat')} className="border border-[#14FF00] rounded-sm py-2 flex flex-col items-center gap-1 text-[10px] font-bold hover:bg-[#14FF00] hover:text-black">
                    <Wind size={16} /> Flee
                  </button>
                </div>
                <button onClick={() => proceedToAction(true)} className="w-full border border-[#14FF00]/50 rounded-sm p-2 text-xs hover:bg-[#14FF00] hover:text-black">
                  Other actions (Scavenge, Meet, …) →
                </button>
              </div>
            ) : (
              <button
                onClick={() => proceedToAction(false)}
                data-bot="encounter-proceed"
                className="w-full border-2 border-[#14FF00] rounded-sm p-3 font-bold hover:bg-[#14FF00] hover:text-black"
              >
                Proceed — it's Safe →
              </button>
            )}
          </div>
        );
      })()}

      {/* ============ ACTION ============ */}
      {stage === 'action' && (
        <div className="space-y-3">
          <ScreenHint id="round-action" />
          {inDanger && (
            <div className="border-2 border-red-500 text-red-500 p-2 text-center font-bold animate-pulse">
              ⚠ IN DANGER — resolve the threat (De-escalate, Oppose, Outwit, Slaughter, or Retreat)
            </div>
          )}

          {inDanger && !activeAction && (
            <button
              onClick={beginCombat}
              className="w-full border-2 border-red-500 text-red-500 p-2 font-bold hover:bg-red-500 hover:text-black"
            >
              ⚔ Open Combat Tracker{encounterFoes.length > 0 ? ` (${encounterFoes.length} foe${encounterFoes.length > 1 ? 's' : ''} waiting)` : ''}
            </button>
          )}

          {activeAction ? (
            <ActionResolver
              action={activeAction}
              onDone={() => {
                // Every Safe Action (tested or not) exposes you in an irradiated location.
                if (activeAction?.category === 'safe') chargeIrradiatedSafeAction();
                if (activeAction) markActionTaken(activeAction.name);
                setActiveAction(null);
              }}
              onFoes={(foes) => setEncounterFoes(prev => [...prev, ...foes])}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {availableActions.map(a => {
                  if (a.name === 'Level Up') {
                    return (
                      <button key={a.name} onClick={() => { setLevelAtOpen(useGameState.getState().level); setShowLevelUp(true); }}
                        className="border border-amber-400 text-amber-400 p-2 text-sm hover:bg-amber-400 hover:text-black text-left">
                        <div className="font-bold">{a.name}</div>
                        <div className="text-[10px] opacity-70">{xp} XP ready to spend</div>
                      </button>
                    );
                  }
                  const onClick = DANGER_MODE[a.name]
                    ? () => startCombatWithMode(DANGER_MODE[a.name])
                    : () => setActiveAction(a);
                  return (
                    <button key={a.name} onClick={onClick}
                      data-bot="action" data-bot-name={a.name} data-bot-category={a.category}
                      className="border border-[#14FF00] p-2 text-sm hover:bg-[#14FF00] hover:text-black text-left">
                      <div className="font-bold">{a.name}</div>
                      {/* Cut at 40 characters this read "Explore the location
                          you're in and see w…", and both beginners said they
                          could not tell two Actions apart. Let it wrap. */}
                      <div className="text-[10px] opacity-60 normal-case">{a.quote}</div>
                    </button>
                  );
                })}
              </div>

              {blockerRoll && (
                <span
                  data-bot="blocker-result"
                  data-bot-name={blockerRoll.name}
                  data-bot-die={blockerRoll.die ?? ''}
                  data-bot-total={blockerRoll.total ?? ''}
                  className="sr-only"
                />
              )}

              {blockerOutcome && (
                <div className="border-2 border-amber-400 p-3 space-y-2 bg-[#1a1405]">
                  <div className="font-bold text-amber-400 flex items-center gap-2">
                    <Flag size={16} /> Clear Blocker — {blockerOutcome.name}
                  </div>
                  {blockerOutcome.die !== undefined && (
                    <div className="text-xs opacity-80">
                      Rolled d20 {blockerOutcome.die} + Level {level} = <span className="text-white font-bold">{blockerOutcome.total}</span>
                    </div>
                  )}
                  <p className="text-xs normal-case opacity-90">{blockerOutcome.effect}</p>
                  <div className="space-y-2">
                    {!blockerOutcome.forcedWin && (
                      <button
                        onClick={takeNewBlocker}
                        className="w-full border-2 border-[#14FF00] p-2 font-bold text-sm hover:bg-[#14FF00] hover:text-black text-left"
                      >
                        Generate a new Blocker — keep going (+1 XP, +2 Luck)
                      </button>
                    )}
                    {blockerOutcome.name === 'Failure' ? (
                      <button
                        onClick={() => resolveQuestFromBlocker(blockerOutcome.name, blockerOutcome.effect, false)}
                        className="w-full border-2 border-red-500 text-red-500 p-2 font-bold text-sm hover:bg-red-500 hover:text-black text-left"
                      >
                        Give up on the Quest — write the Epilogue
                      </button>
                    ) : (
                      <button
                        onClick={() => resolveQuestFromBlocker(blockerOutcome.name, blockerOutcome.effect, true)}
                        className="w-full border-2 border-amber-400 text-amber-400 p-2 font-bold text-sm hover:bg-amber-400 hover:text-black text-left"
                      >
                        Succeed at your Quest (+3 XP) — write the Epilogue
                        <span className="block text-[10px] font-normal normal-case opacity-70">
                          {blockerOutcome.forcedWin ? 'This victory is yours outright.' : 'At the cost this result names.'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {atBlocker && !inDanger && !blockerOutcome && (
                <button onClick={clearBlocker}
                  className="w-full border-2 border-red-500/80 text-red-500 p-2 font-bold hover:bg-red-500 hover:text-black text-left">
                  Clear Main Quest Blocker
                  <span className="block text-[10px] font-normal opacity-70">d20 + Level on the Clear Blocker table</span>
                </button>
              )}

              {sideQuests.some(q => q.status === 'Active') && (
                <div className="border border-amber-400/60 p-2 space-y-1">
                  <div className="text-xs font-bold text-amber-400">ACTIVE SIDE QUESTS:</div>
                  {sideQuests.map((q, i) => q.status === 'Active' && (
                    <div key={i} className="text-xs normal-case border-b border-amber-400/20 pb-1.5 space-y-1">
                      <div className="flex justify-between items-start gap-2">
                        <span>
                          <span className="text-amber-400">[Sq.{q.location}]</span> {q.goal}
                          <span className="opacity-60"> — {q.reward}{q.giver ? ` (for ${q.giver})` : ''}</span>
                        </span>
                        <button
                          onClick={() => completeSideQuest(i)}
                          className="border border-amber-400 text-amber-400 px-3 py-2 min-h-11 shrink-0 hover:bg-amber-400 hover:text-black uppercase"
                        >
                          Complete
                        </button>
                      </div>
                      {mainQuest?.blocker === 'Unknown Location' && (
                        <button
                          onClick={() => tradeRewardForInformation(i)}
                          className="w-full border border-red-500/70 text-red-400 p-1.5 text-left hover:bg-red-500 hover:text-black"
                        >
                          ⚑ Trade this reward for the information
                          <span className="block text-[10px] opacity-70">
                            Give up "{q.reward}" to learn where your Main Quest Blocker actually is.
                          </span>
                        </button>
                      )}
                      {!q.renegotiated && (
                        <div className="flex items-center gap-1 opacity-80">
                          <span className="opacity-60">Reward not fitting?</span>
                          <button
                            onClick={() => renegotiateReward(i, 'luck')}
                            disabled={luck < 1}
                            className="border border-amber-400/60 text-amber-400 px-1.5 py-0.5 hover:bg-amber-400 hover:text-black disabled:opacity-30 uppercase"
                          >⟳ 1 LP</button>
                          <button
                            onClick={() => renegotiateReward(i, 'barter')}
                            className="border border-amber-400/60 text-amber-400 px-1.5 py-0.5 hover:bg-amber-400 hover:text-black uppercase"
                          >⟳ Barter (diff 2)</button>
                        </div>
                      )}
                      {q.questions && (
                        <AnswerBox
                          id={`sq-${i}`}
                          type="side"
                          question={q.questions}
                          showQuestion
                          placeholder="Tap to answer this quest's prompt…"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* ---- End your story (pg.142). Collapsed so it is never a
                   misclick, but always findable — an ending you choose beats
                   one you drift into. ---- */}
              {!inDanger && mainQuest?.status !== 'Completed' && (
                <div className="border border-amber-400/40 rounded-sm">
                  <button
                    onClick={() => setEndMenuOpen(!endMenuOpen)}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-amber-400 hover:bg-amber-400/10"
                  >
                    <span className="flex items-center gap-2"><Flag size={14} /> End your story</span>
                    <ChevronRight size={14} className={endMenuOpen ? 'rotate-90 transition-transform' : 'transition-transform'} />
                  </button>
                  {endMenuOpen && (
                    <div className="p-2 border-t border-amber-400/30 space-y-2">
                      <p className="text-[11px] normal-case opacity-70">
                        Both endings open the Epilogue, where you write your last entry and export your
                        story. Nothing is erased until you explicitly choose to start a new Dweller.
                      </p>
                      <button
                        onClick={completeMainQuest}
                        className="w-full border-2 border-amber-400 text-amber-400 p-2 font-bold text-sm hover:bg-amber-400 hover:text-black text-left"
                      >
                        Complete Main Quest (+3 XP)
                        {/* This used to assert "You achieved your Goal" from
                            Round 1, having done nothing — a beginner called
                            the ending "self-certified". You still decide; the
                            app no longer claims it for you. */}
                        <span className="block text-[10px] font-normal normal-case opacity-70">
                          Say your Goal is done: {mainQuest?.goal}
                        </span>
                      </button>
                      <button
                        onClick={settleDown}
                        className="w-full border-2 border-[#14FF00] p-2 font-bold text-sm hover:bg-[#14FF00] hover:text-black text-left"
                      >
                        Settle Down
                        <span className="block text-[10px] font-normal normal-case opacity-70">
                          Stop wandering. You found somewhere worth staying.
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Kept well clear of "End your story" just above it: both
                  beginners said they nearly mis-tapped, and the two are a
                  Round apart in consequence. This one only ends the Round. */}
              <button
                onClick={() => setStage('journal')}
                disabled={inDanger}
                data-bot="end-actions"
                className="w-full border-2 border-[#14FF00] p-3 font-bold hover:bg-[#14FF00] hover:text-black disabled:opacity-40 mt-6"
              >
                {inDanger ? 'Resolve the Danger first…' : 'Finish this Round → write it up'}
              </button>
            </>
          )}
        </div>
      )}

      {/* ============ JOURNAL ============ */}
      {stage === 'journal' && (
        <div className="space-y-3">
          <ScreenHint id="round-journal" />
          <div className="text-sm font-bold">=== Round {round} — {gameDate(day)} ===</div>
          {currentEncounter?.question && (
            <div className="border border-amber-400/50 p-2 space-y-1">
              <div className="text-xs normal-case text-amber-400">Prompt: {currentEncounter.question}</div>
              <AnswerBox
                id={currentEncounter.type === 'blocker' ? `blocker-${currentSector}` : `enc-r${round}`}
                type={currentEncounter.type === 'blocker' ? 'main' : 'encounter'}
                question={currentEncounter.question}
              />
            </div>
          )}
          {/* A blank box with no way in: the understanding checks flag it and
              a beginner facing "what happened this round?" has to invent the
              whole thing. These are starts, not answers — tapping one puts the
              words in the box, where they can be changed or deleted. */}
          {journalDraft.trim() === '' && (
            <div className="flex flex-wrap gap-1">
              <span className="text-[10px] opacity-60 w-full normal-case">Stuck? Tap one to start, then write over it:</span>
              {[
                'What I will remember from this is',
                'It cost me',
                'I am starting to think',
              ].map(seed => (
                <button
                  key={seed}
                  onClick={() => setJournalDraft(seed + ' ')}
                  className="border border-[#14FF00]/50 px-2 py-1.5 min-h-11 text-[11px] normal-case hover:bg-[#14FF00] hover:text-black"
                >
                  {seed}…
                </button>
              ))}
            </div>
          )}
          <textarea
            value={journalDraft}
            onChange={e => setJournalDraft(e.target.value)}
            placeholder="WHAT DID THIS ROUND COST YOU, OR CHANGE IN YOU? A SENTENCE OR TWO IS PLENTY."
            className="w-full h-40 bg-transparent border border-[#14FF00] p-3 text-white outline-none focus:bg-[#051a05] normal-case placeholder:text-[#14FF00]/30"
            spellCheck="false"
          />
          <button onClick={finishRound} data-bot="finish-round" className="w-full border-2 border-[#14FF00] p-3 font-bold hover:bg-[#14FF00] hover:text-black animate-pulse">
            Complete Round {round} → Begin Round {round + 1}
          </button>
        </div>
      )}

      {epilogueKind && <EpilogueModal kind={epilogueKind} onClose={() => setEpilogueKind(null)} />}

      {showLevelUp && <LevelUpModal onClose={() => {
        markActionTaken('Level Up');
        // Leveling Up is a Safe Action — if a level was actually gained here, the irradiated ground still bites.
        if (useGameState.getState().level > levelAtOpen) chargeIrradiatedSafeAction();
        setShowLevelUp(false);
      }} />}
    </div>
  );
}
