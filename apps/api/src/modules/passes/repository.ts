import type { Pass } from '@vm/shared';
import type { Query } from '../../db/database.js';
import { statusOf, type PassRules } from '../access/rules.js';

export interface PassRow extends PassRules {
  id: string;
  houseId: string;
  houseLabel: string;
  visitorName: string;
  visitorPlate: string | null;
  codeVersion: number;
}

export const PASS_SELECT = `
  SELECT p.id, p.house_id AS "houseId", h.label AS "houseLabel", p.visitor_name AS "visitorName",
    p.visitor_plate AS "visitorPlate", p.kind, p.valid_from AS "validFrom", p.valid_until AS "validUntil",
    p.weekdays, to_char(p.daily_start, 'HH24:MI') AS "dailyStart", to_char(p.daily_end, 'HH24:MI') AS "dailyEnd",
    p.revoked_at AS "revokedAt", p.code_version AS "codeVersion",
    NOT pass_enabled(p.house_id, p.created_by) AS "suspended"
  FROM visit_passes p JOIN houses h ON h.id = p.house_id`;

export async function findPass(query: Query, id: string): Promise<PassRow | undefined> {
  const [row] = await query<PassRow>(`${PASS_SELECT} WHERE p.id = $1`, [id]);
  return row;
}

export function toPass(row: PassRow, now: Date): Pass {
  const { revokedAt: _revokedAt, codeVersion: _codeVersion, suspended: _suspended, ...pass } = row;
  return {
    ...pass,
    validFrom: row.validFrom.toISOString(),
    validUntil: row.validUntil.toISOString(),
    status: statusOf(row, now),
  };
}
