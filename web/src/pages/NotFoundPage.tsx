import { Link } from 'react-router';
import { SiteHeader } from '../components/SiteHeader.tsx';
import { useTitle } from '../components/useTitle.ts';

export function NotFoundPage() {
  useTitle('Такой страницы нет');
  return (
    <>
      <div className="wall">
        <SiteHeader />
      </div>
      <main className="wrap">
        <div className="loading">
          <h1>Такой страницы нет</h1>
          <p>
            <Link className="link-button" to="/">
              На главную
            </Link>
          </p>
        </div>
      </main>
    </>
  );
}
