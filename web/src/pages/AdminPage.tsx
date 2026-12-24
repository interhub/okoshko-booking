import { Link, Navigate } from 'react-router';
import { useSession } from '../api/session.tsx';
import { ScheduleForm } from '../components/ScheduleForm.tsx';
import { ShareLink } from '../components/ShareLink.tsx';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { UpcomingBookings } from '../components/UpcomingBookings.tsx';
import { useTitle } from '../components/useTitle.ts';
import { WebhookLog } from '../components/WebhookLog.tsx';
import '../styles/admin.css';

export function AdminPage() {
  useTitle('Мой календарь');
  const { me, setMe } = useSession();
  if (me && !me.person) return <Navigate to="/login?next=/admin" replace />;
  const calendar = me?.calendar;

  return (
    <div className="wall admin-screen">
      <SiteHeader />
      <main className="wrap">
        <h1>Мой календарь</h1>
        {!me && <p className="loading">Загружаем календарь…</p>}
        {me && !calendar && (
          <section className="admin-panel admin-invite">
            <p>У вас пока нет календаря.</p>
            <Link className="btn" to="/start">
              Создать календарь
            </Link>
          </section>
        )}
        {calendar && (
          <>
            <p className="admin-title">{calendar.title}</p>
            <div className="admin-grid" key={me.person?.phone}>
              <ShareLink slug={calendar.slug} />
              <ScheduleForm calendar={calendar} onSaved={(saved) => setMe({ ...me, calendar: saved })} />
              <UpcomingBookings calendar={calendar} />
              <WebhookLog />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
