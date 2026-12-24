import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Me } from '../../../shared/contract.ts';
import { api, messageOf } from '../api/client.ts';
import { useSession } from '../api/session.tsx';
import { DEMO_ADMIN_PHONE, DEMO_CALENDAR_PATH, DEMO_CLIENT_PHONE, TEST_CODE } from '../lib/demo.ts';

function Row({ title, text }: { title: string; text: string }) {
  return (
    <>
      <span>
        <b>{title}</b>
        <span className="demo-text">{text}</span>
      </span>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 12h17M14 6l6 6-6 6" />
      </svg>
    </>
  );
}

/** Three ways into the example data; two of them sign in under a demo person. */
export function DemoList() {
  const { setMe } = useSession();
  const navigate = useNavigate();
  const [busyPhone, setBusyPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const enter = async (phone: string, path: string) => {
    setBusyPhone(phone);
    setError(null);
    try {
      setMe(await api.post<Me>('/auth/login', { phone, code: TEST_CODE }));
      void navigate(path);
    } catch (reason) {
      setError(messageOf(reason));
      setBusyPhone(null);
    }
  };

  const signInRow = (phone: string, path: string, title: string, text: string) => (
    <li>
      <button type="button" className="demo-row" disabled={busyPhone !== null} onClick={() => void enter(phone, path)}>
        <Row title={title} text={busyPhone === phone ? 'Входим…' : text} />
      </button>
    </li>
  );

  return (
    <>
      <ul className="demo-list">
        {signInRow(DEMO_ADMIN_PHONE, '/admin', 'Кабинет администратора', 'Расписание, часы и записи')}
        <li>
          <Link className="demo-row" to={DEMO_CALENDAR_PATH}>
            <Row title="Календарь для клиента" text="Студия «Полдень», бачата" />
          </Link>
        </li>
        {signInRow(DEMO_CLIENT_PHONE, '/my', 'Кабинет клиента', 'Мои записи и их отмена')}
      </ul>
      {error && (
        <p className="notice-error demo-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
