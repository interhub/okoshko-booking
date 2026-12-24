import { useState } from 'react';
import { Link } from 'react-router';
import type { ClientBooking } from '../../../shared/contract.ts';
import { foreignTimezone, longDate } from '../lib/format.ts';

const PAGE_SIZE = 12;

interface CancelControlProps {
  isSending: boolean;
  onCancel: () => void;
}

function CancelControl({ isSending, onCancel }: CancelControlProps) {
  const [step, setStep] = useState<'idle' | 'asking' | 'declined'>('idle');
  if (step !== 'asking') {
    return (
      <button className="btn btn-plain" type="button" autoFocus={step === 'declined'} onClick={() => setStep('asking')}>
        Отменить
      </button>
    );
  }
  return (
    <div className="my-confirm reveal" role="group" aria-label="Отменить запись?">
      <p>Отменить запись?</p>
      <button className="btn" type="button" disabled={isSending} onClick={onCancel}>
        Да, отменить
      </button>
      <button className="btn btn-plain" type="button" autoFocus disabled={isSending} onClick={() => setStep('declined')}>
        Нет
      </button>
    </div>
  );
}

function When({ booking }: { booking: ClientBooking }) {
  const city = foreignTimezone(booking.timezone);
  return (
    <>
      <p className="my-when">
        {longDate(booking.date)}, {booking.time}
      </p>
      {city && <p className="muted">Часовой пояс: {city}</p>}
    </>
  );
}

interface BookingListProps {
  bookings: ClientBooking[];
  sendingId?: string | null;
  /** Without it the rows have no cancel button. */
  onCancel?: (id: string) => void;
}

export function BookingList({ bookings, sendingId, onCancel }: BookingListProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  return (
    <>
      <ul className="my-list">
        {bookings.slice(0, limit).map((booking) => (
          <li key={booking.id} className="my-row">
            <When booking={booking} />
            <Link className="my-title" to={`/c/${booking.calendar.slug}`}>
              {booking.calendar.title}
            </Link>
            {booking.status === 'cancelled' && <p className="my-cancelled">отменена</p>}
            {onCancel && <CancelControl isSending={sendingId === booking.id} onCancel={() => onCancel(booking.id)} />}
          </li>
        ))}
      </ul>
      {bookings.length > limit && (
        <button className="btn btn-plain" type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>
          Показать ещё
        </button>
      )}
    </>
  );
}
