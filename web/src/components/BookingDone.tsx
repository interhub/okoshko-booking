import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { longDate } from '../lib/format.ts';
import type { Choice } from './useBooking.ts';

interface BookingDoneProps {
  booked: Choice;
  title: string | null;
  onMore: () => void;
}

export function BookingDone({ booked, title, onMore }: BookingDoneProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <section className="wrap booking-done reveal">
      <div>
        <h1 ref={heading} tabIndex={-1}>
          Вы записаны
        </h1>
        <p className="booking-done-time">
          {longDate(booked.date)}, {booked.time}
        </p>
        {title && <p>{title}</p>}
        <Link className="btn" to="/my">
          Мои записи
        </Link>
        <button className="btn btn-plain" type="button" onClick={onMore}>
          Выбрать ещё время
        </button>
      </div>
    </section>
  );
}
