import { type CalendarDay, type PublicCalendar, SLOT_MINUTES } from '../../../shared/contract.ts';
import { longDate, timezoneName } from '../lib/format.ts';
import { BookingPanel } from './BookingPanel.tsx';
import { DayStrip } from './DayStrip.tsx';
import { HourWindow } from './HourWindow.tsx';
import type { Booking, Choice } from './useBooking.ts';

interface CalendarViewProps {
  calendar: PublicCalendar;
  day: CalendarDay | null;
  choice: Choice | null;
  booking: Booking;
  onDay: (date: string) => void;
  onHour: (startsAt: string) => void;
}

function CalendarIntro({ calendar }: { calendar: PublicCalendar }) {
  const { title, ownerName, format, capacity, timezone } = calendar;
  // After «до» the noun is in the genitive: «до 2 человек», «до 21 человека».
  const people = capacity % 10 === 1 && capacity % 100 !== 11 ? 'человека' : 'человек';
  const who = format === 'group' ? `Группа до ${capacity} ${people}, занятие ${SLOT_MINUTES} минут` : `Индивидуально, ${SLOT_MINUTES} минут`;
  return (
    <div className="wrap calendar-intro">
      <h1>{title}</h1>
      {ownerName !== title && <p className="calendar-owner">Ведёт {ownerName}</p>}
      <p>{who}</p>
      {Intl.DateTimeFormat().resolvedOptions().timeZone !== timezone && <p>Часовой пояс: {timezoneName(timezone)}</p>}
    </div>
  );
}

export function CalendarView({ calendar, day, choice, booking, onDay, onHour }: CalendarViewProps) {
  const hasFree = calendar.days.some(({ slots }) => slots.some((slot) => slot.free > 0 && !slot.mine));
  return (
    <main>
      <CalendarIntro calendar={calendar} />
      <DayStrip days={calendar.days} selected={day?.date ?? null} onSelect={onDay} />
      {!hasFree && <p className="wrap calendar-empty">В ближайшие две недели свободного времени нет.</p>}
      {day && (
        <div className="calendar-layout">
          <fieldset className="facade">
            <legend>{longDate(day.date)}</legend>
            <p className="facade-hint">{day.slots.some((slot) => slot.free > 0 && !slot.mine) ? 'Выберите свободное окошко' : 'В этот день всё занято'}</p>
            <div className="facade-grid">
              {day.slots.map((slot, order) => (
                <HourWindow
                  key={slot.startsAt}
                  slot={slot}
                  order={order}
                  format={calendar.format}
                  capacity={calendar.capacity}
                  isChecked={choice?.startsAt === slot.startsAt}
                  onChoose={onHour}
                />
              ))}
            </div>
          </fieldset>
          <BookingPanel booking={booking} choice={choice} />
        </div>
      )}
    </main>
  );
}
