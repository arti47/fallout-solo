import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameState } from '../store/gameState';
import { useUIState } from '../store/uiState';

import Step1Vault from './creation/Step1Vault';
import Step2Special from './creation/Step2Special';
import Step3Skills from './creation/Step3Skills';
import Step4Vitals from './creation/Step4Vitals';
import Step5Equipment from './creation/Step5Equipment';
import Step6Description from './creation/Step6Description';
import Step7Quest from './creation/Step7Quest';
import { quickCreateCharacter } from '../utils/quickStart';
import { Zap } from 'lucide-react';

export default function CharacterCreation() {
  const [step, setStep] = useState(1);
  const navigate = useNavigate();
  const { vault, mainQuest, special, skills } = useGameState();
  const { showAlert } = useUIState();

  // Book invariants per stage (pg.61-69). "Next Step" used to be unconditional,
  // so a player could walk past Stage 3 with unspent ranks or the wrong number
  // of Tag skills and finish an illegal character.
  const stageProblem = (n: number): string | null => {
    if (n === 1 && !vault) return 'Generate your Vault before continuing (Stage 1).';
    if (n === 2) {
      const spent = Object.values(special).reduce((a, b) => a + b, 0);
      // Every Attribute starts at 4 (28 total) and creation distributes +12.
      if (spent < 40) return `You still have ${40 - spent} S.P.E.C.I.A.L. point(s) to spend.`;
      if (spent > 40) return 'You have spent too many S.P.E.C.I.A.L. points.';
    }
    if (n === 3) {
      const tags = skills.filter(k => k.isTag).length;
      if (tags !== 2) return `Choose exactly 2 Tag skills (you have ${tags}).`;
      if (!skills.some(k => k.rank > 0)) return 'Assign your skill ranks before continuing (Stage 3).';
    }
    return null;
  };

  const playNow = () => {
    const made = quickCreateCharacter();
    showAlert(
      `${made.name}, of Vault ${made.vault}.\n\n` +
      `Your quest: ${made.goal}\nIn your way: ${made.blocker}\n\n` +
      `Everything is rolled. Just press the big green button each Round — it tells you exactly what to do.`,
      undefined,
      'YOUR STORY BEGINS'
    );
    navigate('/round');
  };

  const handleNext = () => {
    const problem = stageProblem(step);
    if (problem) { showAlert(problem); return; }
    setStep((s) => Math.min(7, s + 1));
  };
  const handlePrev = () => setStep((s) => Math.max(1, s - 1));

  const handleFinish = () => {
    // Basic validation
    if (!vault) {
      showAlert("Please generate a Vault in Step 1 first!");
      setStep(1);
      return;
    }
    // Re-check every earlier stage, so no illegal character can be finished by
    // skipping ahead.
    for (const n of [2, 3]) {
      const problem = stageProblem(n);
      if (problem) { showAlert(problem); setStep(n); return; }
    }
    if (!mainQuest) {
      showAlert("Please generate a Main Quest in Step 7!");
      return;
    }

    // Stage 5: +2 Supplies. Stage 6: the description answers open the Journal.
    useGameState.setState((state) => {
      const v = state.vault;
      const q = state.mainQuest;
      const lines = [
        '== VAULT-TEC OFFICIAL RECORD ==',
        `NAME: ${state.name || 'Unknown Dweller'}`,
        state.appearance ? `APPEARANCE: ${state.appearance}` : null,
        state.personality ? `PERSONALITY: ${state.personality}` : null,
        state.motivation ? `MOTIVATION: ${state.motivation}` : null,
        `VAULT: ${v?.number} — ${v?.experiment} (${v?.population})`,
        v?.region ? `REGION: ${v.region}` : null,
        v?.truths?.length ? `VAULT TRUTHS: ${v.truths.join(', ')}` : null,
        `VAULT REPUTATION: ${v?.reputation}`,
        v?.npcName ? `LINKED NPC: ${v.npcName}${v.npcDetails ? ` — ${v.npcDetails}` : ''}` : null,
        '',
        `MAIN QUEST: ${q?.goal}${q?.goalDesc ? ` — ${q.goalDesc}` : ''}`,
        `BLOCKER: ${q?.blocker}${q?.blockerLocation ? ` (Map Square ${q.blockerLocation})` : ' (location unknown)'}`,
        '',
        'Entry 1: Left the Vault today. The sun is too bright.',
        ''
      ].filter((l): l is string => l !== null);
      return {
        // Book rule (pg.69): creation grants exactly 2 Supplies.
        supplies: 2,
        journalText: lines.join('\n')
      };
    });
    
    // Straight into the game loop — the Round tab opens with a Round 1
    // briefing. Landing on a static stat sheet left new players with no
    // call to action.
    navigate('/round');
  };

  // max-h-full, not flex-1: the card hugs its content when the stage is short
  // enough to fit, and only grows to the screen when it is not. Either way the
  // card is the thing that scrolls, which is what lets the pinned Previous /
  // Next Step row at the foot of this file stick inside its border — sticky
  // anchors to the nearest SCROLLING ancestor, and a box that grows to its
  // content never scrolls, so the row had nowhere to pin and sat below the
  // fold. On a landscape phone that left Stage 4, which has no other controls,
  // with nothing to tap at all.
  return (
    <main className="flex flex-col max-h-full overflow-y-auto custom-scrollbar w-full max-w-2xl border-2 border-[#14FF00] px-4 pt-4 pb-0 bg-black">
      <h1 className="text-2xl mb-4 text-center uppercase tracking-wider border-b-2 border-[#14FF00] pb-2 font-bold">
        Vault-Tec Registration
      </h1>
      
      {step === 1 && (
        <div className="border-2 border-amber-400 p-3 mb-4 space-y-2 bg-[#1a1405]">
          <button
            onClick={playNow}
            data-bot="quick-start"
            className="w-full border-2 border-amber-400 text-amber-400 p-4 font-bold uppercase text-base hover:bg-amber-400 hover:text-black transition-colors flex items-center justify-center gap-2 animate-pulse"
          >
            <Zap size={20} /> Play now — roll everything for me
          </button>
          <p className="text-xs normal-case text-center opacity-80">
            Makes a complete, rules-legal Dweller in one tap and drops you into Round 1.
            You can change any of it later. Or build your own below.
          </p>
        </div>
      )}

      {/* The PAGE scrolls, not a pane inside it. As an inner scroller this
          collapsed to zero height at 200% text — the stage's own controls ended
          up 500px below the fold with no way to reach them — and before that it
          overlapped the nav row instead. */}
      <div className="flex-1 pr-2 uppercase">
        {step === 1 && <Step1Vault />}
        {step === 2 && <Step2Special onComplete={handleNext} />}
        {step === 3 && <Step3Skills onComplete={handleNext} />}
        {step === 4 && <Step4Vitals onComplete={handleNext} />}
        {step === 5 && <Step5Equipment onComplete={handleNext} />}
        {step === 6 && <Step6Description />}
        {step === 7 && <Step7Quest />}

        {/* Inside the scrolling area: at 200% text an extra block between the
            content and the nav row overlapped the controls above it. */}
        {step < 7 && stageProblem(step) && (
          <p className="mt-4 text-xs normal-case text-amber-400 border border-amber-400/50 p-2" role="status">
            Before the next stage: {stageProblem(step)}
          </p>
        )}
      </div>

      {/* Pinned to the bottom of the creation screen. A stage can be longer
          than the screen — on a landscape phone Stage 4 showed nothing
          tappable at all until you scrolled — and this row is the only way on
          from every one of them, so it stays where a thumb is. */}
      <div className="sticky bottom-0 z-10 -mx-4 px-4 bg-black mt-4 pt-4 pb-4 border-t-2 border-[#14FF00] flex flex-wrap gap-2 justify-between uppercase font-bold">
        {/* On Stage 1 there is nothing to go back to. A greyed-out control with
            no reason reads as broken, so it simply is not there yet. */}
        {step > 1 ? (
          <button
            onClick={handlePrev}
            className="px-6 py-3 border-2 border-[#14FF00] min-w-0 hover:bg-[#14FF00] hover:text-black transition-colors"
          >
            Previous
          </button>
        ) : <span />}

        {step < 7 ? (
          <button
            onClick={handleNext}
            disabled={!!stageProblem(step)}
            title={stageProblem(step) ?? undefined}
            className="px-6 py-3 border-2 border-[#14FF00] min-w-0 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#14FF00] hover:bg-[#14FF00] hover:text-black transition-colors"
          >
            Next Step
          </button>
        ) : (
          <button 
            onClick={handleFinish}
            className="px-6 py-3 border-2 border-[#14FF00] min-w-0 bg-[#051a05] hover:bg-[#14FF00] hover:text-black transition-colors animate-pulse"
          >
            Enter Wasteland
          </button>
        )}
      </div>
    </main>
  );
}
