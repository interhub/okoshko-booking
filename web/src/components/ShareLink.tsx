import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

const COPIED_MS = 2000;

export function ShareLink({ slug }: { slug: string | null }) {
  const field = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'refused'>('idle');

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = window.setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copy]);

  if (!slug) {
    return (
      <section className="admin-panel admin-link">
        <h2>Ссылка для клиентов</h2>
        <p>Проверьте расписание и сохраните. После этого появится ссылка для клиентов.</p>
      </section>
    );
  }
  const path = `/c/${slug}`;
  const address = `${window.location.origin}${path}`;

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopy('copied');
    } catch {
      field.current?.focus();
      field.current?.select();
      setCopy('refused');
    }
  };

  return (
    <section className="admin-panel admin-link">
      <h2>Ссылка для клиентов</h2>
      <div className="field">
        <input ref={field} aria-label="Адрес календаря" readOnly value={address} />
      </div>
      <div className="link-actions">
        <button className="btn" type="button" onClick={copyAddress}>
          {copy === 'copied' ? 'Скопировано' : 'Скопировать'}
        </button>
        <Link className="btn btn-plain" to={path}>
          Открыть
        </Link>
      </div>
      <p className="muted" role="status">
        {copy === 'refused' ? 'Браузер не дал скопировать. Адрес выделен, скопируйте его вручную.' : ''}
      </p>
    </section>
  );
}
