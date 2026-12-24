import type { CSSProperties } from 'react';
import type { BookingFormat, Slot } from '../../../shared/contract.ts';
import { plural } from '../lib/format.ts';

interface HourWindowProps {
  slot: Slot;
  format: BookingFormat;
  capacity: number;
  order: number;
  isChecked: boolean;
  onChoose: (startsAt: string) => void;
}

function describeSlot(slot: Slot, format: BookingFormat) {
  if (slot.mine) return { kind: 'mine', text: 'вы записаны', spoken: 'вы записаны' };
  if (slot.free <= 0) return { kind: 'full', text: 'мест нет', spoken: 'мест нет' };
  if (format === 'individual') return { kind: 'free', text: 'свободно', spoken: 'свободно' };
  if (slot.free === 1) return { kind: 'last', text: 'последнее', spoken: 'последнее место' };
  const places = plural(slot.free, 'место', 'места', 'мест');
  return { kind: 'free', text: places, spoken: `свободно ${places}` };
}

export function HourWindow({ slot, format, capacity, order, isChecked, onChoose }: HourWindowProps) {
  const { kind, text, spoken } = describeSlot(slot, format);
  const taken = Math.min(100, Math.max(0, ((capacity - slot.free) / capacity) * 100));
  const blind = { '--taken': taken, '--order': order } as CSSProperties;

  return (
    <label className={`hour hour-${kind}`}>
      <input
        type="radio"
        name="hour"
        value={slot.startsAt}
        aria-label={`${slot.time}, ${spoken}`}
        checked={isChecked}
        disabled={slot.mine || slot.free <= 0}
        onChange={() => onChoose(slot.startsAt)}
      />
      <span className="hour-pane">
        <i className="window-leaf hour-leaf-left" />
        <i className="window-leaf hour-leaf-right" />
        {!slot.mine && <span className="window-blind" style={blind} />}
        <span className="hour-text">
          <span className="hour-time">{slot.time}</span>
          <span className="hour-state">{isChecked ? 'выбрано' : text}</span>
        </span>
      </span>
    </label>
  );
}
