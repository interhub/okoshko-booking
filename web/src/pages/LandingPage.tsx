import { Link } from 'react-router';
import { useSession } from '../api/session.tsx';
import { DemoList } from '../components/DemoList.tsx';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { useTitle } from '../components/useTitle.ts';
import '../styles/landing.css';

export function LandingPage() {
  const { me } = useSession();
  useTitle('Запись по ссылке');
  const isOwner = Boolean(me?.calendar);

  return (
    <div className="landing">
      <div className="wall">
        <SiteHeader />
      </div>
      <main className="landing-main">
        <div className="wall landing-wall">
          <div className="wrap landing-hero">
            <section>
              <h1>Клиенты сами занимают свободные окошки</h1>
              <p className="landing-lead">Отметьте дни и часы, отправьте ссылку, и человек запишется с телефона.</p>
              <Link className="btn landing-start" to={isOwner ? '/admin' : '/start'}>
                {isOwner ? 'Открыть мой календарь' : 'Создать календарь'}
              </Link>
            </section>
            <figure className="landing-window">
              <div className="landing-opening">
                <div className="landing-shutter" />
                <div className="landing-frame">
                  <img src="/photo.jpg" alt="Пара улыбается и танцует среди других танцующих" />
                </div>
                <div className="landing-shutter" />
              </div>
              <div className="landing-sill" />
            </figure>
          </div>
        </div>
        <section className="landing-examples">
          <div className="wrap">
            <h2>Посмотреть на примере</h2>
            <DemoList />
          </div>
        </section>
      </main>
    </div>
  );
}
