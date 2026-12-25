import { useGameState } from '../store/gameState';

interface Props {
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Try Your Luck (1 LP), the one pre-roll spend.
 *
 *  This used to be written out twice — once in the Round resolver and once in
 *  combat — with a bare 13x13 checkbox and two different descriptions of the
 *  same rule. One component now serves both, with a fingertip-sized row. */
export default function TryYourLuck({ checked, onChange }: Props) {
  const { luck, special } = useGameState();
  const unavailable = luck < 1;

  return (
    <label
      className={`flex items-center gap-2 min-h-11 text-xs normal-case cursor-pointer ${unavailable ? 'opacity-40 cursor-not-allowed' : ''}`}
      title={unavailable ? 'You have no Luck Points left to spend.' : undefined}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={unavailable}
        onChange={(e) => onChange(e.target.checked)}
        className="w-5 h-5 shrink-0 accent-[#14FF00]"
      />
      <span>
        Try Your Luck — spend 1 Luck Point, roll at or under your Luck attribute ({special.L})
        {unavailable ? ' (none left)' : ''}
      </span>
    </label>
  );
}
