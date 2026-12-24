import { randomUUID } from 'node:crypto';
import type { Person } from '../../../shared/contract.ts';
import type { Db } from '../db/open.ts';

export interface StoredPerson extends Person {
  id: string;
}

const SELECT = 'SELECT id, phone, first_name AS firstName, last_name AS lastName FROM people';

export function findPersonByPhone(db: Db, phone: string): StoredPerson | null {
  return db.prepare<[string], StoredPerson>(`${SELECT} WHERE phone = ?`).get(phone) ?? null;
}

export function findPersonById(db: Db, id: string): StoredPerson | null {
  return db.prepare<[string], StoredPerson>(`${SELECT} WHERE id = ?`).get(id) ?? null;
}

/** A client who has a calendar keeps the name on it: a booking elsewhere must not rename that calendar. */
export function saveClient(db: Db, person: Person, now: number): string {
  const known = findPersonByPhone(db, person.phone);
  if (known && db.prepare('SELECT 1 FROM calendars WHERE owner_id = ?').get(known.id)) return known.id;
  return savePerson(db, person, now);
}

/** Call only after the code from the phone is checked: the last confirmed name wins. Returns the person id. */
export function savePerson(db: Db, person: Person, now: number): string {
  const row = db
    .prepare<[string, string, string, string, number], { id: string }>(
      `INSERT INTO people (id, phone, first_name, last_name, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (phone) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name
       RETURNING id`,
    )
    .get(randomUUID(), person.phone, person.firstName, person.lastName, now);
  if (!row) throw new Error('The person was not saved');
  return row.id;
}
