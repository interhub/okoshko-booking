import { AppError } from './errors.ts';

const RUSSIAN_LOCAL_LENGTH = 10;
/** «+8 921…» is a mixed-up «8 921…»: no country has the code 89. */
const RUSSIAN_MOBILE_AFTER_8 = /^89\d{9}$/;
const INTERNATIONAL = /^\+[1-9]\d{9,14}$/;

/** One person is one phone, so every way of writing it becomes the same +79991234567. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const hasPlus = raw.trim().startsWith('+');
  let phone = `+${digits}`;
  if (!hasPlus && digits.length === RUSSIAN_LOCAL_LENGTH) phone = `+7${digits}`;
  if (!hasPlus && digits.length === RUSSIAN_LOCAL_LENGTH + 1 && digits.startsWith('8')) phone = `+7${digits.slice(1)}`;
  if (RUSSIAN_MOBILE_AFTER_8.test(digits)) phone = `+7${digits.slice(1)}`;
  const isRussianWrong = phone.startsWith('+7') && digitsOf(phone) !== RUSSIAN_LOCAL_LENGTH + 1;
  if (!INTERNATIONAL.test(phone) || isRussianWrong) {
    throw new AppError('invalid_phone', 'Проверьте номер телефона, например +7 921 123-45-67.');
  }
  return phone;
}

function digitsOf(phone: string): number {
  return phone.length - 1;
}
