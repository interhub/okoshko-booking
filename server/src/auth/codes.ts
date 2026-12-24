import type { Config } from '../config.ts';
import { AppError } from '../lib/errors.ts';

/** Prototype: no SMS leaves and the code is always `config.testCode`. An SMS provider is called from here. */
export function sendCode(phone: string): void {
  void phone;
}

export function assertCode(config: Config, code: string): void {
  if (code !== config.testCode) {
    throw new AppError('wrong_code', 'Неверный код. В прототипе всегда подходит 0000.');
  }
}
