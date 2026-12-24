import { type Draft, hoursOf, toggleDay, WEEKDAYS, withCommonHours } from './scheduleDraft.ts';
import { TimeRange } from './TimeRange.tsx';

export function WorkingHours({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  return (
    <>
      <fieldset>
        <legend>Рабочие дни</legend>
        <div className="weekdays">
          {WEEKDAYS.map(({ weekday, short, full }) => {
            const isOn = draft.weekdays.includes(weekday);
            return (
              <button
                key={weekday}
                type="button"
                className="weekday"
                aria-pressed={isOn}
                aria-label={full}
                onClick={() => onChange(toggleDay(draft, weekday))}
              >
                {short}
                <span aria-hidden="true">{isOn ? '✓' : '-'}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      {!draft.isPerDay && <TimeRange legend="Время работы" hours={draft.common} onChange={(common) => onChange(withCommonHours(draft, common))} />}
      <label className="choice">
        <input type="checkbox" checked={draft.isPerDay} onChange={() => onChange({ ...draft, isPerDay: !draft.isPerDay })} />
        Разное время по дням
      </label>
      {draft.isPerDay &&
        draft.weekdays.map((weekday) => (
          <TimeRange
            key={weekday}
            legend={WEEKDAYS[weekday - 1]?.full ?? ''}
            hours={hoursOf(draft, weekday)}
            onChange={(hours) => onChange({ ...draft, byDay: { ...draft.byDay, [weekday]: hours } })}
          />
        ))}
    </>
  );
}
