import { Link, useNavigate } from 'react-router';
import { useSession } from '../api/session.tsx';

export function SiteHeader() {
  const { me, signOut } = useSession();
  const navigate = useNavigate();

  const leave = async () => {
    await signOut();
    void navigate('/');
  };

  return (
    <header className="site-header wrap">
      <Link className="site-logo" to="/">
        Окошко
      </Link>
      {me && (
        <nav className="site-nav" aria-label="Кабинет">
          {me.calendar && <Link to="/admin">Мой календарь</Link>}
          {me.person && <Link to="/my">Мои записи</Link>}
          {me.person ? (
            <button type="button" onClick={leave}>
              Выйти
            </button>
          ) : (
            <Link to="/login">Войти</Link>
          )}
        </nav>
      )}
    </header>
  );
}
