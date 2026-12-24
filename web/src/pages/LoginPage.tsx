import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import type { Me } from '../../../shared/contract.ts';
import { ApiError, api } from '../api/client.ts';
import { useSession } from '../api/session.tsx';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { CodeForm } from '../components/CodeForm.tsx';
import { Field } from '../components/Field.tsx';
import { useTitle } from '../components/useTitle.ts';
import { usePhoneStep } from '../components/usePhoneStep.ts';

/** Only a path of this site: `//host` and `/\host` lead outside. */
function localPath(next: string | null): string | null {
  if (!next?.startsWith('/') || next.startsWith('//') || !URL.canParse(next, window.location.origin)) return null;
  return new URL(next, window.location.origin).origin === window.location.origin ? next : null;
}

export function LoginPage() {
  useTitle('Вход');
  const { me, setMe, refresh } = useSession();
  const [params] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [isUnknownPhone, setIsUnknownPhone] = useState(false);
  const step = usePhoneStep(phone);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (me?.person) return <Navigate to={localPath(params.get('next')) ?? (me.calendar ? '/admin' : '/my')} replace />;

  const login = async (code: string) => {
    setIsUnknownPhone(false);
    try {
      setMe(await api.post<Me>('/auth/login', { phone, code }));
    } catch (error) {
      setIsUnknownPhone(error instanceof ApiError && error.code === 'unknown_phone');
      throw error;
    }
  };

  const back = () => {
    setIsUnknownPhone(false);
    step.back();
  };

  return (
    <AuthLayout title="Вход">
      {step.isCodeStep ? (
        <CodeForm phone={phone} submitLabel="Войти" onCode={login} onBack={back} />
      ) : (
        <form className="auth-form" onSubmit={step.submit}>
          <Field label="Телефон" type="tel" autoComplete="tel" placeholder="+7" required value={phone} onChange={(event) => setPhone(event.target.value)} />
          {step.error && (
            <p className="notice-error" role="alert">
              {step.error}
            </p>
          )}
          <button className="btn" type="submit" disabled={step.isSending}>
            Получить код
          </button>
        </form>
      )}
      {isUnknownPhone && (
        <Link className="auth-switch" to="/start" state={{ phone }}>
          Создать календарь на этот номер
        </Link>
      )}
    </AuthLayout>
  );
}
