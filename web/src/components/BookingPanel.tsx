import { type FormEvent, useEffect, useRef } from 'react';
import { useSession } from '../api/session.tsx';
import { shortWeekday } from '../lib/format.ts';
import { CodeForm } from './CodeForm.tsx';
import { Field } from './Field.tsx';
import type { Booking, Choice } from './useBooking.ts';

const PHONE_SCREEN = '(max-width: 899px)';
const NOT_BLANK = '.*\\S.*';

function ContactFields({ contact, setContact }: Booking) {
  const bind = (key: keyof typeof contact) => ({
    value: contact[key],
    onChange: (event: { target: { value: string } }) => setContact({ ...contact, [key]: event.target.value }),
    required: true,
    pattern: NOT_BLANK,
  });
  return (
    <div className="fields">
      <Field label="Имя" autoComplete="given-name" maxLength={60} {...bind('firstName')} />
      <Field label="Фамилия" autoComplete="family-name" maxLength={60} {...bind('lastName')} />
      <Field wide label="Телефон" type="tel" autoComplete="tel" placeholder="+7" maxLength={30} {...bind('phone')} />
    </div>
  );
}

interface BookingPanelProps {
  booking: Booking;
  choice: Choice | null;
}

export function BookingPanel({ booking, choice }: BookingPanelProps) {
  const { me } = useSession();
  const panel = useRef<HTMLElement>(null);
  const startsAt = choice?.startsAt;

  useEffect(() => {
    const box = panel.current?.getBoundingClientRect();
    if (!startsAt || !box || !window.matchMedia(PHONE_SCREEN).matches) return;
    if (box.top < 0 || box.bottom > window.innerHeight) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [startsAt]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (choice) void booking.start(choice);
  };
  const label = choice ? `Записаться на ${shortWeekday(choice.date)}, ${choice.time}` : 'Записаться';

  return (
    <section className="booking-panel" ref={panel}>
      <h2>Кого записать</h2>
      {booking.error && (
        <p className="notice-error" role="alert">
          {booking.error}
        </p>
      )}
      {!me && <p className="loading">Загружаем…</p>}
      {me && !me.person && booking.isCodeStep && choice && (
        <CodeForm phone={booking.contact.phone} submitLabel={label} onBack={booking.back} onCode={(code) => booking.confirm(choice, code)} />
      )}
      {me && (me.person || !booking.isCodeStep || !choice) && (
        <form onSubmit={submit}>
          {me.person ? (
            <p className="booking-person">
              <b>
                {me.person.firstName} {me.person.lastName}
              </b>
              <span>{me.person.phone}</span>
            </p>
          ) : (
            <ContactFields {...booking} />
          )}
          {!choice && <p className="booking-hint">Выберите время</p>}
          <button className="btn" type="submit" disabled={!choice || booking.isSending}>
            {label}
          </button>
        </form>
      )}
    </section>
  );
}
