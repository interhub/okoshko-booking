/** All moments are UTC epoch milliseconds. Every statement can run again on an existing file. */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id),
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE REFERENCES people(id),
  slug TEXT UNIQUE,
  business_name TEXT,
  format TEXT NOT NULL CHECK (format IN ('individual', 'group')),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  timezone TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (format = 'group' OR capacity = 1)
) STRICT;

CREATE TABLE IF NOT EXISTS working_days (
  calendar_id TEXT NOT NULL REFERENCES calendars(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_minute INTEGER NOT NULL,
  end_minute INTEGER NOT NULL,
  PRIMARY KEY (calendar_id, weekday),
  CHECK (start_minute >= 0 AND end_minute <= 1440 AND end_minute - start_minute >= 60)
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  calendar_id TEXT NOT NULL REFERENCES calendars(id),
  client_id TEXT NOT NULL REFERENCES people(id),
  client_first_name TEXT NOT NULL,
  client_last_name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  seat_no INTEGER NOT NULL CHECK (seat_no >= 1),
  status TEXT NOT NULL CHECK (status IN ('active', 'cancelled')),
  created_at INTEGER NOT NULL,
  cancelled_at INTEGER
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS one_client_per_seat
  ON bookings (calendar_id, starts_at, seat_no) WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS one_seat_per_client
  ON bookings (calendar_id, starts_at, client_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bookings_of_client ON bookings (client_id, starts_at);

CREATE TABLE IF NOT EXISTS webhook_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  calendar_id TEXT NOT NULL REFERENCES calendars(id),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  last_error TEXT,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS outbox_due ON webhook_outbox (status, next_attempt_at);

CREATE TABLE IF NOT EXISTS external_events (
  event_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  received_at INTEGER NOT NULL
) STRICT;
`;
