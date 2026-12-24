import { type FormEvent, useState } from 'react';
import { messageOf } from '../api/client.ts';
import { Field } from './Field.tsx';

interface CodeFormProps {
  phone: string;
  submitLabel: string;
  /** Rejects with an error to show; the person stays on this step. */
  onCode: (code: string) => Promise<void>;
  onBack: () => void;
}

/** The second step of every form with a phone: one field for the code. */
export function CodeForm({ phone, submitLabel, onCode, onBack }: CodeFormProps) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSending(true);
    setError(null);
    try {
      await onCode(code);
    } catch (reason) {
      setError(messageOf(reason));
      setIsSending(false);
    }
  };

  return (
    <form className="code-form reveal" onSubmit={submit}>
      <Field
        className="code-input"
        label={`Код для ${phone}`}
        hint="Это прототип: SMS не приходит, введите 0000."
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={4}
        required
        autoFocus
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      {error && (
        <p className="notice-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn" type="submit" disabled={isSending}>
        {submitLabel}
      </button>
      <button className="link-button" type="button" onClick={onBack}>
        Изменить данные
      </button>
    </form>
  );
}
