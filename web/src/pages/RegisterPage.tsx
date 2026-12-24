import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Me, RegisterInput } from '../../../shared/contract.ts';
import { api } from '../api/client.ts';
import { useSession } from '../api/session.tsx';
import { AuthLayout } from '../components/AuthLayout.tsx';
import { CodeForm } from '../components/CodeForm.tsx';
import { RegisterFields } from '../components/RegisterFields.tsx';
import { useTitle } from '../components/useTitle.ts';
import { usePhoneStep } from '../components/usePhoneStep.ts';

const EMPTY = { firstName: '', lastName: '', phone: '', businessName: '' };

export function RegisterPage() {
  useTitle('Новый календарь');
  const { setMe } = useSession();
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const step = usePhoneStep(values.phone);

  const register = async (code: string) => {
    const input: RegisterInput = { ...values, code, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    setMe(await api.post<Me>('/calendars', input));
    void navigate('/admin');
  };

  return (
    <AuthLayout title="Новый календарь">
      {step.isCodeStep ? (
        <CodeForm phone={values.phone} submitLabel="Создать календарь" onCode={register} onBack={step.back} />
      ) : (
        <form className="auth-form" onSubmit={step.submit}>
          <RegisterFields values={values} onChange={setValues} />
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
      <Link className="auth-switch" to="/login">
        Уже есть календарь? Войти
      </Link>
    </AuthLayout>
  );
}
