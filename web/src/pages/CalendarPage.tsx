import { useState } from 'react';
import { useParams } from 'react-router';
import type { PublicCalendar } from '../../../shared/contract.ts';
import { useLoad } from '../api/useLoad.ts';
import { BookingDone } from '../components/BookingDone.tsx';
import { CalendarView } from '../components/CalendarView.tsx';
import { LoadError } from '../components/LoadError.tsx';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { useBooking } from '../components/useBooking.ts';
import { useTitle } from '../components/useTitle.ts';
import '../styles/booking-panel.css';
import '../styles/calendar.css';
import '../styles/day-strip.css';

function CalendarScreen({ slug }: { slug: string }) {
  const { data, error, isMissing, reload } = useLoad<PublicCalendar>(`/public/${slug}`);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [pickedHour, setPickedHour] = useState<string | null>(null);
  const booking = useBooking({ slug, reload, onRelease: () => setPickedHour(null) });
  useTitle(data ? `${data.title}: запись` : 'Запись');

  const days = data?.days ?? [];
  const day =
    days.find((item) => item.date === pickedDate && item.slots.length > 0) ??
    days.find((item) => item.slots.some((slot) => slot.free > 0 && !slot.mine)) ??
    days.find((item) => item.slots.length > 0) ??
    null;
  const slot = day?.slots.find((item) => item.startsAt === pickedHour && item.free > 0 && !item.mine);
  const choice = day && slot ? { startsAt: slot.startsAt, date: day.date, time: slot.time } : null;

  const pickDay = (date: string) => {
    setPickedDate(date);
    setPickedHour(null);
    booking.clearError();
  };
  const pickHour = (startsAt: string) => {
    setPickedDate(day?.date ?? null);
    setPickedHour(startsAt);
    booking.clearError();
  };

  const renderBody = () => {
    if (booking.booked) {
      const { title = null, timezone = null } = data ?? {};
      return <BookingDone booked={booking.booked} title={title} timezone={timezone} onMore={booking.closeBooked} />;
    }
    if (isMissing) {
      return (
        <div className="wrap">
          <p className="loading">Такого календаря нет. Проверьте ссылку.</p>
        </div>
      );
    }
    const failure = error && <LoadError message={error} onRetry={() => void reload()} />;
    if (!data) {
      return failure || (
        <div className="wrap">
          <p className="loading">Загружаем календарь…</p>
        </div>
      );
    }
    return (
      <>
        {failure}
        <CalendarView calendar={data} day={day} choice={choice} booking={booking} onDay={pickDay} onHour={pickHour} />
      </>
    );
  };

  return (
    <div className="calendar-page wall">
      <SiteHeader />
      {renderBody()}
    </div>
  );
}

export function CalendarPage() {
  const { slug = '' } = useParams();
  return <CalendarScreen key={slug} slug={slug} />;
}
