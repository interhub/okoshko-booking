import { type FormEvent, useState } from 'react';
import type { OwnCalendar } from '../../../shared/contract.ts';
import { ApiError, api, messageOf } from '../api/client.ts';
import { useSession } from '../api/session.tsx';
import { FormatChoice } from './FormatChoice.tsx';
import { describeHours, type Draft, draftFrom, findProblem, toInput } from './scheduleDraft.ts';
import { WorkingHours } from './WorkingHours.tsx';

interface ScheduleFormProps {
  calendar: OwnCalendar;
  onSaved: (calendar: OwnCalendar) => void;
}

type Status = { kind: 'idle' | 'sending' | 'saved' } | { kind: 'failed'; message: string };

export function ScheduleForm({ calendar, onSaved }: ScheduleFormProps) {
  const { refresh } = useSession();
  const [draft, setDraft] = useState(() => draftFrom(calendar));
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const problem = findProblem(draft);
  const isSending = status.kind === 'sending';

  const change = (next: Draft) => {
    setDraft(next);
    setStatus({ kind: 'idle' });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    setStatus({ kind: 'sending' });
    try {
      const saved = await api.put<OwnCalendar>('/calendar/schedule', toInput(draft));
      onSaved(saved);
      setDraft(draftFrom(saved));
      setStatus({ kind: 'saved' });
    } catch (reason) {
      setStatus({ kind: 'failed', message: messageOf(reason) });
      if (reason instanceof ApiError && reason.code === 'unauthorized') await refresh();
    }
  };

  return (
    <form className="admin-panel admin-schedule" noValidate onSubmit={save} aria-labelledby="schedule-title">
      <h2 id="schedule-title">Расписание</h2>
      <fieldset className="schedule-fields" disabled={isSending}>
        <FormatChoice draft={draft} onChange={change} />
        <WorkingHours draft={draft} onChange={change} />
      </fieldset>
      <p className={problem ? 'notice-error' : 'schedule-summary'} role="status">
        {problem ?? describeHours(draft)}
      </p>
      <p className="muted">Уже сделанные записи останутся.</p>
      {status.kind === 'failed' && (
        <p className="notice-error" role="alert">
          {status.message}
        </p>
      )}
      <button className="btn" type="submit" disabled={isSending || problem !== null}>
        {calendar.slug ? 'Сохранить расписание' : 'Сохранить и получить ссылку'}
      </button>
      <p className="saved-note" role="status">
        {status.kind === 'saved' ? 'Сохранено' : ''}
      </p>
    </form>
  );
}
