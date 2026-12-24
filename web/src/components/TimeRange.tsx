import { useId } from 'react';
import { minutesToTime } from '../lib/format.ts';
import type { Hours } from './scheduleDraft.ts';

const STEP_MINUTES = 30;
const STEPS_IN_DAY = (24 * 60) / STEP_MINUTES;
const STARTS = Array.from({ length: STEPS_IN_DAY }, (_, index) => index * STEP_MINUTES);
const ENDS = STARTS.map((minute) => minute + STEP_MINUTES);

interface TimeSelectProps {
  label: string;
  value: number;
  options: number[];
  onChange: (minute: number) => void;
}

function TimeSelect({ label, value, options, onChange }: TimeSelectProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {options.map((minute) => (
          <option key={minute} value={minute}>
            {minutesToTime(minute)}
          </option>
        ))}
      </select>
    </div>
  );
}

interface TimeRangeProps {
  legend: string;
  hours: Hours;
  onChange: (hours: Hours) => void;
}

export function TimeRange({ legend, hours, onChange }: TimeRangeProps) {
  return (
    <fieldset className="time-range">
      <legend>{legend}</legend>
      <div className="fields">
        <TimeSelect label="с" value={hours.startMinute} options={STARTS} onChange={(startMinute) => onChange({ ...hours, startMinute })} />
        <TimeSelect label="до" value={hours.endMinute} options={ENDS} onChange={(endMinute) => onChange({ ...hours, endMinute })} />
      </div>
    </fieldset>
  );
}
