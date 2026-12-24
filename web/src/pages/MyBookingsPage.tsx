import { useState } from 'react';
import { Navigate } from 'react-router';
import type { ClientBooking } from '../../../shared/contract.ts';
import { ApiError, api, messageOf } from '../api/client.ts';
import { useSession } from '../api/session.tsx';
import { useLoad } from '../api/useLoad.ts';
import { BookingList } from '../components/BookingList.tsx';
import { LoadError } from '../components/LoadError.tsx';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { useTitle } from '../components/useTitle.ts';
import '../styles/my-bookings.css';

function useCancel(reload: () => Promise<void>) {
  const { refresh } = useSession();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFreed, setIsFreed] = useState(false);

  const cancel = async (id: string) => {
    setSendingId(id);
    setError(null);
    setIsFreed(false);
    try {
      await api.post(`/my/bookings/${id}/cancel`);
      setIsFreed(true);
      await reload();
    } catch (reason) {
      setError(messageOf(reason));
      if (reason instanceof ApiError && reason.code === 'unauthorized') await refresh();
      else if (reason instanceof ApiError && reason.code === 'too_late') await reload();
    }
    setSendingId(null);
  };

  return { sendingId, error, isFreed, cancel };
}

function MyBookings() {
  const { data, error, reload } = useLoad<ClientBooking[]>('/my/bookings');
  const { sendingId, error: cancelError, isFreed, cancel } = useCancel(reload);

  const failure = error && <LoadError message={error} onRetry={() => void reload()} />;
  if (!data) return failure || <p className="loading">Загружаем записи…</p>;

  const byStart = [...data].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const upcoming = byStart.filter((booking) => booking.status === 'active' && booking.canCancel);
  const past = byStart.filter((booking) => !upcoming.includes(booking)).reverse();

  return (
    <>
      {failure}
      {cancelError && (
        <p className="notice-error" role="alert">
          {cancelError}
        </p>
      )}
      <p className="my-freed" role="status">
        {isFreed && 'Место снова свободно'}
      </p>
      {upcoming.length > 0 ? (
        <BookingList bookings={upcoming} sendingId={sendingId} onCancel={(id) => void cancel(id)} />
      ) : (
        <p>Предстоящих записей нет. Чтобы записаться, откройте ссылку на календарь и выберите свободное время.</p>
      )}
      {past.length > 0 && (
        <details className="my-past" open={isFreed || undefined}>
          <summary>Прошедшие и отменённые</summary>
          <BookingList bookings={past} />
        </details>
      )}
    </>
  );
}

export function MyBookingsPage() {
  const { me } = useSession();
  useTitle('Мои записи');

  if (me && !me.person) return <Navigate to="/login?next=/my" replace />;
  return (
    <>
      <div className="wall">
        <SiteHeader />
        <h1 className="wrap my-heading">Мои записи</h1>
      </div>
      <main className="wrap my-page">{me ? <MyBookings key={me.person?.phone} /> : <p className="loading">Загружаем записи…</p>}</main>
    </>
  );
}
