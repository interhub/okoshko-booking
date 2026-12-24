import type { ErrorCode } from '../../../shared/contract.ts';

const STATUS: Record<ErrorCode, number> = {
  invalid_input: 400,
  invalid_phone: 400,
  wrong_code: 401,
  unknown_phone: 404,
  unauthorized: 401,
  not_found: 404,
  slot_unavailable: 409,
  slot_full: 409,
  already_booked: 409,
  too_late: 409,
  internal: 500,
};

/** An expected refusal. The message is shown to the person as it is. */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }

  get status(): number {
    return STATUS[this.code];
  }
}
