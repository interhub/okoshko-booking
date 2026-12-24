import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useSession } from '../api/session.tsx';

export function SiteHeader() {
  const { me, signOut } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const loginPath = pathname.startsWith('/c/') ? `/login?next=${encodeURIComponent(pathname)}` : '/login';
  const [hasFailed, setHasFailed] = useState(false);

  const leave = async () => {
    try {
      await signOut();
      setHasFailed(false);
      void navigate('/');
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <header className="site-header wrap">
      <Link className="site-logo" to="/">
        Окошко
      </Link>
      {me && (
        <nav className="site-nav" aria-label="Кабинет">
          {me.calendar && <Link to="/admin">Календарь</Link>}
          {me.person && <Link to="/my">Мои записи</Link>}
          {me.person ? (
            <button type="button" onClick={leave}>
              {hasFailed ? 'Нет связи, выйти ещё раз' : 'Выйти'}
            </button>
          ) : (
            <Link to={loginPath}>Войти</Link>
          )}
        </nav>
      )}
    </header>
  );
}
