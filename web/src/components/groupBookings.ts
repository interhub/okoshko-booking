import type { AdminBooking } from '../../../shared/contract.ts';

export interface Hour {
  startsAt: string;
  date: string;
  time: string;
  bookings: AdminBooking[];
}

/** The server sends bookings sorted by start. */
export function groupByHour(bookings: AdminBooking[]): Hour[] {
  const hours: Hour[] = [];
  for (const booking of bookings) {
    const last = hours.at(-1);
    if (last?.startsAt === booking.startsAt) last.bookings.push(booking);
    else hours.push({ startsAt: booking.startsAt, date: booking.date, time: booking.time, bookings: [booking] });
  }
  return hours;
}

export function groupByDay(hours: Hour[]): { date: string; hours: Hour[] }[] {
  const days: { date: string; hours: Hour[] }[] = [];
  for (const hour of hours) {
    const last = days.at(-1);
    if (last?.date === hour.date) last.hours.push(hour);
    else days.push({ date: hour.date, hours: [hour] });
  }
  return days;
}
