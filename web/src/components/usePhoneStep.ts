import { type FormEvent, useState } from 'react';
import { api, messageOf } from '../api/client.ts';

/** The first step of a form with a phone: asks for a code, then shows the code step. */
export function usePhoneStep(phone: string) {
  const [isCodeStep, setIsCodeStep] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSending(true);
    setError(null);
    try {
      await api.post('/auth/code', { phone });
      setIsCodeStep(true);
    } catch (reason) {
      setError(messageOf(reason));
    }
    setIsSending(false);
  };

  return { isCodeStep, error, isSending, submit, back: () => setIsCodeStep(false) };
}
