import { MAX_GROUP } from '../../../shared/contract.ts';
import { Field } from './Field.tsx';
import { type Draft, MIN_GROUP } from './scheduleDraft.ts';

const FORMATS: { value: Draft['format']; label: string }[] = [
  { value: 'individual', label: 'Один клиент на час' },
  { value: 'group', label: 'Группа' },
];

export function FormatChoice({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  return (
    <fieldset className="choice-group">
      <legend>Кого принимаете</legend>
      {FORMATS.map(({ value, label }) => (
        <label key={value} className="choice">
          <input type="radio" name="format" checked={draft.format === value} onChange={() => onChange({ ...draft, format: value })} />
          {label}
        </label>
      ))}
      {draft.format === 'group' && (
        <Field
          label="Сколько мест"
          type="number"
          inputMode="numeric"
          min={MIN_GROUP}
          max={MAX_GROUP}
          value={draft.capacity}
          onChange={(event) => onChange({ ...draft, capacity: event.target.value })}
        />
      )}
    </fieldset>
  );
}
