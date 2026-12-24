import type { RegisterInput } from '../../../shared/contract.ts';
import { Field } from './Field.tsx';

/** Limits of `registerSchema`. */
const NAME_MAX_LENGTH = 60;
const PHONE_MAX_LENGTH = 30;
const BUSINESS_MAX_LENGTH = 80;
/** `required` alone lets a value of spaces through. */
const NOT_BLANK = '.*\\S.*';

type Values = Required<Pick<RegisterInput, 'firstName' | 'lastName' | 'phone' | 'businessName'>>;

export function RegisterFields({ values, onChange }: { values: Values; onChange: (values: Values) => void }) {
  const bind = (key: keyof Values) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => onChange({ ...values, [key]: event.target.value }),
  });

  return (
    <div className="fields">
      <Field label="Имя" autoComplete="given-name" required pattern={NOT_BLANK} maxLength={NAME_MAX_LENGTH} {...bind('firstName')} />
      <Field label="Фамилия" autoComplete="family-name" required pattern={NOT_BLANK} maxLength={NAME_MAX_LENGTH} {...bind('lastName')} />
      <Field
        wide
        label="Телефон"
        type="tel"
        autoComplete="tel"
        placeholder="+7"
        required
        pattern={NOT_BLANK}
        maxLength={PHONE_MAX_LENGTH}
        {...bind('phone')}
      />
      <Field
        wide
        label="Название бизнеса"
        hint="Можно не указывать"
        autoComplete="organization"
        maxLength={BUSINESS_MAX_LENGTH}
        {...bind('businessName')}
      />
    </div>
  );
}
