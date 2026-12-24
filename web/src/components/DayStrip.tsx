import { useEffect, useRef } from 'react';
import type { CalendarDay } from '../../../shared/contract.ts';
import { dayOfMonth, longDate, shortMonth, shortWeekday } from '../lib/format.ts';

interface DayStripProps {
  days: CalendarDay[];
  selected: string | null;
  onSelect: (date: string) => void;
}

export function DayStrip({ days, selected, onSelect }: DayStripProps) {
  const chosen = useRef<HTMLButtonElement>(null);

  // The first free day may lie beyond the right edge of a phone.
  useEffect(() => {
    chosen.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  return (
    <nav className="day-strip" aria-label="Выбор дня">
      <ul>
        {days.map(({ date, slots }) => {
          const isClosed = slots.length === 0;
          const isChosen = date === selected;
          return (
            <li key={date}>
              <button
                ref={isChosen ? chosen : undefined}
                className="day"
                type="button"
                disabled={isClosed}
                aria-pressed={isClosed ? undefined : isChosen}
                aria-label={isClosed ? `${longDate(date)}, записи нет` : longDate(date)}
                onClick={() => onSelect(date)}
              >
                {shortWeekday(date)}
                <b>{dayOfMonth(date)}</b>
                {isClosed ? 'нет' : shortMonth(date)}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
