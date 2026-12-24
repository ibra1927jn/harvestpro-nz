/**
 * Un día de cosecha generado (siempre el mismo para una misma semilla) y sus
 * cifras calculadas APARTE, con aritmética de minutos y céntimos y sin usar nada
 * de harvestMetrics. Los tests comparan con esto lo que enseñan las pantallas.
 */
import type { BucketRecord, HarvestSettings, Picker } from '@/types';
import type { ContractRate } from '@/services/harvestMetrics/pay';

const MIN = 60_000;
/** Mínimo legal que vale en las fechas de los tests (2026) */
const LEGAL_MINIMUM = 23.95;

/** Azar repetible */
export function random(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

export interface PersonFigures {
  id: string;
  name: string;
  teamLeaderId: string | null;
  buckets: number;
  hours: number;
  /** Céntimos */
  piece: number;
  premium: number;
  topUp: number;
  total: number;
  /** Mínimo por hora de esa persona (empresa, legal o contrato), sin el festivo */
  minWage: number;
  working: boolean;
}

export interface HarvestDay {
  now: Date;
  crew: Picker[];
  bucketRecords: BucketRecord[];
  settings: HarvestSettings;
  contractRates: Map<string, ContractRate[]>;
  expected: {
    people: PersonFigures[];
    buckets: number;
    piece: number;
    premium: number;
    topUp: number;
    total: number;
    working: number;
    /** Cubetas de los últimos 120 minutos */
    lastTwoHours: number;
  };
}

/** `now` tiene que ser por la tarde en Nueva Zelanda: los turnos empiezan entre 6 y 7 h antes */
export function harvestDay(nowIso: string, { seed = 7, holiday = false, people = 60 } = {}): HarvestDay {
  const rnd = random(seed);
  const now = Date.parse(nowIso);
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(now));
  const iso = (ms: number) => new Date(ms).toISOString();
  const settings: HarvestSettings = {
    piece_rate: 6.8, min_wage_rate: 24.1, min_buckets_per_hour: 4, target_tons: 40, shift_start_time: '07:00',
    piece_rates: [
      { orchardId: 'o1', effectiveDate: ymd, variety: null, pieceRate: 6.8 },
      { orchardId: 'o1', effectiveDate: ymd, variety: 'Lapins', pieceRate: 9.35 },
    ],
  };
  const crew: Picker[] = [];
  const bucketRecords: BucketRecord[] = [];
  const contractRates = new Map<string, ContractRate[]>();
  const figures: PersonFigures[] = [];
  let lastTwoHours = 0;
  const person = (id: string, name: string, role: string, extra: Partial<Picker> = {}) => ({
    id, picker_id: `C-${id}`, name, role, status: 'active', orchard_id: 'o1', team_leader_id: null, avatar: 'T',
    current_row: 0, total_buckets_today: 0, hours: 0, qcStatus: [], safety_verified: true, ...extra,
  }) as unknown as Picker;

  for (let i = 0; i < 4; i++) crew.push(person(`tl${i}`, `Leader ${i}`, 'team_leader', { checked_in_today: true, check_in: iso(now - 6 * 60 * MIN) }));

  for (let i = 0; i < people; i++) {
    const id = `p${i}`;
    const name = `Picker ${i}`;
    const teamLeaderId = i % 9 === 0 ? null : `tl${i % 4}`;
    // Uno de cada cinco no vino hoy: es plantilla, pero no puede aparecer en ninguna cifra
    if (i % 5 === 4) { crew.push(person(id, name, 'picker', { team_leader_id: teamLeaderId as string })); continue; }

    // Tramos: abierto, cerrado, o dos (salió y volvió: el hueco no se paga)
    const start = now - (360 + Math.floor(rnd() * 60)) * MIN;
    const kind = i % 3;
    const shifts = kind === 0
      ? [{ check_in: start, check_out: null as number | null }]
      : kind === 1
        ? [{ check_in: start, check_out: now - Math.floor(rnd() * 90) * MIN as number | null }]
        : [{ check_in: start, check_out: start + 150 * MIN as number | null }, { check_in: start + 200 * MIN, check_out: null }];
    const breakAt = i % 2 === 0 ? start + 120 * MIN : null;
    const breakMinutes = 30;
    const worked = shifts.reduce((sum, s) => sum + ((s.check_out ?? now) - s.check_in) / MIN, 0) - (breakAt === null ? 0 : Math.min(breakMinutes, ((shifts[0].check_out ?? now) - breakAt) / MIN));
    const hours = Math.round((worked / 60) * 100) / 100;

    let minWage = Math.max(settings.min_wage_rate, LEGAL_MINIMUM);
    if (i % 4 === 1) {
      const rate = [23, 26.5, 30][i % 3];
      contractRates.set(id, [
        { hourly_rate: rate, start_date: '2026-01-05', end_date: null, status: 'active' },
        // Uno ya acabado y otro sin firmar: hoy no cuentan
        { hourly_rate: 60, start_date: '2025-01-05', end_date: '2025-06-01', status: 'expired' },
        { hourly_rate: 70, start_date: '2026-01-05', end_date: null, status: 'draft' },
      ]);
      minWage = Math.max(minWage, rate);
    }

    const dbShifts = shifts.map((s, n) => ({
      id: `${id}-s${n}`, orchard_id: 'o1', check_in: iso(s.check_in), check_out: s.check_out === null ? null : iso(s.check_out),
      break_start: n === 0 && breakAt !== null ? iso(breakAt) : null, break_minutes: breakMinutes,
    }));
    const last = dbShifts[dbShifts.length - 1];
    crew.push(person(id, name, 'picker', {
      team_leader_id: teamLeaderId as string, checked_in_today: true, check_in: last.check_in as string, check_out: last.check_out as string,
      shifts: dbShifts as Picker['shifts'],
    }));

    let buckets = 0;
    let piece = 0;
    const scans = Math.floor(rnd() * 45);
    for (let n = 0; n < scans; n++) {
      const shift = shifts[Math.floor(rnd() * shifts.length)];
      const end = shift.check_out ?? now;
      const at = shift.check_in + Math.floor(rnd() * (end - shift.check_in - MIN));
      const variety = rnd() < 0.4 ? 'Lapins' : 'Sweetheart';
      const rejected = rnd() < 0.08;
      const deleted = !rejected && rnd() < 0.05;
      bucketRecords.push({
        id: `${id}-b${n}`, picker_id: id, orchard_id: 'o1', variety, row_number: 1 + (n % 12), scanned_at: iso(at), created_at: iso(at + 5 * MIN),
        quality_grade: rejected ? 'reject' : 'A', deleted_at: deleted ? iso(now) : null,
      } as unknown as BucketRecord);
      if (rejected || deleted) continue;
      buckets++;
      piece += variety === 'Lapins' ? 935 : 680;
      if (now - at <= 120 * MIN) lastTwoHours++;
    }
    const premium = holiday ? Math.round(piece / 2) : 0;
    const minimum = hours * minWage * (holiday ? 1.5 : 1) * 100;
    const topUp = Math.max(0, Math.ceil(minimum - piece - premium - 1e-4));
    figures.push({ id, name, teamLeaderId, buckets, hours, piece, premium, topUp, total: piece + premium + topUp, minWage, working: last.check_out === null });
  }

  const sum = (f: (p: PersonFigures) => number) => figures.reduce((s, p) => s + f(p), 0);
  return {
    now: new Date(now), crew, bucketRecords, settings, contractRates,
    expected: {
      people: figures, buckets: sum(p => p.buckets), piece: sum(p => p.piece), premium: sum(p => p.premium), topUp: sum(p => p.topUp),
      total: sum(p => p.total), working: figures.filter(p => p.working).length, lastTwoHours,
    },
  };
}
