import { useState } from 'react';
import type { BookInput } from '../../../shared/contract.ts';
import { ApiError, api, messageOf } from '../api/client.ts';
import { useSession } from '../api/session.tsx';

const LOST_SLOT_CODES: string[] = ['slot_full', 'slot_unavailable', 'already_booked'];
const LOST_CONNECTION = 'Связь прервалась, запись могла сохраниться. Попробуйте ещё раз: второй записи на этот час не будет.';
const EMPTY_CONTACT = { firstName: '', lastName: '', phone: '' };

export interface Choice {
  startsAt: string;
  date: string;
  time: string;
}

interface BookingOptions {
  slug: string;
  reload: () => Promise<void>;
  /** Unselects the hour. */
  onRelease: () => void;
}

export function useBooking({ slug, reload, onRelease }: BookingOptions) {
  const { me, refresh } = useSession();
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [isCodeStep, setIsCodeStep] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [booked, setBooked] = useState<Choice | null>(null);

  /** Rejects with everything except a lost slot and a lost connection, which are handled here. */
  const book = async (choice: Choice, withContact?: BookInput['contact']) => {
    try {
      await api.post(`/public/${slug}/bookings`, { startsAt: choice.startsAt, contact: withContact } satisfies BookInput);
    } catch (reason) {
      if (!(reason instanceof ApiError)) throw reason;
      const isOffline = reason.code === 'offline';
      if (!isOffline && !LOST_SLOT_CODES.includes(reason.code)) throw reason;
      setError(isOffline ? LOST_CONNECTION : reason.message);
      setIsCodeStep(false);
      await refresh();
      // The hour stays chosen after a lost connection: a repeat answers whether the booking was saved.
      if (isOffline) return;
      onRelease();
      await reload();
      return;
    }
    setBooked(choice);
    setIsCodeStep(false);
    onRelease();
    void reload();
    void refresh();
  };

  const start = async (choice: Choice) => {
    setIsSending(true);
    setError(null);
    try {
      if (me?.person) {
        await book(choice);
      } else {
        await api.post('/auth/code', { phone: contact.phone });
        setIsCodeStep(true);
      }
    } catch (reason) {
      setError(messageOf(reason));
      if (reason instanceof ApiError && reason.code === 'unauthorized') await refresh();
    }
    setIsSending(false);
  };

  return {
    contact,
    setContact,
    isCodeStep,
    error,
    isSending,
    booked,
    start,
    confirm: (choice: Choice, code: string) => book(choice, { ...contact, code }),
    back: () => setIsCodeStep(false),
    clearError: () => setError(null),
    closeBooked: () => setBooked(null),
  };
}

export type Booking = ReturnType<typeof useBooking>;
