import { useState } from 'react';
import type { AdminBooking, OwnCalendar } from '../../../shared/contract.ts';
import { useLoad } from '../api/useLoad.ts';
import { longDate } from '../lib/format.ts';
import { groupByDay, groupByHour, type Hour } from './groupBookings.ts';
import { LoadError } from './LoadError.tsx';
import { useRefresh } from './useRefresh.ts';

const HOURS_PER_PAGE = 12;

function HourRow({ hour, calendar }: { hour: Hour; calendar: OwnCalendar }) {
  return (
    <li className="booking-hour">
      <p className="booking-time">
        {hour.time}
        {calendar.format === 'group' && <span>{`${hour.bookings.length} из ${calendar.capacity}`}</span>}
      </p>
      <ul>
        {hour.bookings.map(({ id, client }) => (
          <li key={id}>
            <span>{`${client.firstName} ${client.lastName}`}</span>
            <a href={`tel:${client.phone}`}>{client.phone}</a>
          </li>
        ))}
      </ul>
    </li>
  );
}

function BookingList({ bookings, calendar }: { bookings: AdminBooking[]; calendar: OwnCalendar }) {
  const [limit, setLimit] = useState(HOURS_PER_PAGE);
  const hours = groupByHour(bookings);
  if (hours.length === 0) return <p>Записей пока нет. Отправьте ссылку клиентам.</p>;
  return (
    <>
      {groupByDay(hours.slice(0, limit)).map((day) => (
        <div key={day.date}>
          <h3>{longDate(day.date)}</h3>
          <ul>
            {day.hours.map((hour) => (
              <HourRow key={hour.startsAt} hour={hour} calendar={calendar} />
            ))}
          </ul>
        </div>
      ))}
      {hours.length > limit && (
        <button className="btn btn-plain" type="button" onClick={() => setLimit(limit + HOURS_PER_PAGE)}>
          Показать ещё
        </button>
      )}
    </>
  );
}

export function UpcomingBookings({ calendar }: { calendar: OwnCalendar }) {
  const { data, error, reload } = useLoad<AdminBooking[]>('/calendar/bookings');
  const { isBusy, refresh } = useRefresh(reload);

  return (
    <section className="admin-panel admin-bookings">
      <div className="panel-head">
        <h2>Записи</h2>
        <button className="btn btn-plain" type="button" disabled={isBusy} onClick={refresh}>
          {isBusy ? 'Обновляем…' : 'Обновить'}
        </button>
      </div>
      {error && <LoadError message={error} onRetry={() => void refresh()} />}
      {!error && !data && <p className="muted">Загружаем записи…</p>}
      {data && <BookingList bookings={data} calendar={calendar} />}
    </section>
  );
}
