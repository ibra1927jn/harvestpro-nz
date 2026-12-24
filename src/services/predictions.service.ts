/**
 * Predictions Service — previsión de cubetas de los próximos días, con regresión
 * lineal y media móvil sobre los días de cosecha COMPLETOS de las dos últimas semanas.
 *
 * @module services/predictions.service
 */
import { supabase } from '@/services/supabase';
import { logger } from '@/utils/logger';
import { addDaysYMD, dateInNZST, nzMidnight, todayNZST } from '@/utils/nzst';
import { analyticsTrendsRepository } from '@/repositories/analytics-trends.repository';
import { countsAsBucket } from '@/services/harvestMetrics/buckets';
import { fetchAllRows } from '@/utils/fetchAllRows';

// =============================================
// TYPES
// =============================================

export interface YieldPrediction {
  date: string;
  predicted_buckets: number;
  confidence: number; // 0-1
}

export type QualityTrajectory = 'improving' | 'stable' | 'declining';

export interface PredictionDashboard {
  /** Vacío: aún no hay MIN_DAYS días completos de cosecha para prever nada */
  yield_predictions: YieldPrediction[];
  summary: {
    predicted_total_7d: number;
    avg_daily_yield: number;
    /** null = no se sabe (sin previsión o sin fichajes de esos días) */
    recommended_crew_size: number | null;
    quality_trajectory: QualityTrajectory | null;
  };
}

const LOOKBACK_DAYS = 14;
const DAYS_AHEAD = 7;
const MIN_DAYS = 3;

// =============================================
// STATISTICAL HELPERS
// =============================================

/** Simple linear regression: returns [slope, intercept] */
function linearRegression(points: Array<{ x: number; y: number }>): {
  slope: number;
  intercept: number;
} {
  const n = points.length;
  if (n < 2) return { slope: 0, intercept: points[0]?.y || 0 };

  let sumX = 0,
    sumY = 0,
    sumXY = 0,
    sumX2 = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumX2 += p.x * p.x;
  }

  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  return { slope, intercept };
}

/** Moving average with configurable window */
function movingAverage(values: number[], window: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - window + 1);
    const slice = values.slice(start, i + 1);
    result.push(slice.reduce((a, b) => a + b, 0) / slice.length);
  }
  return result;
}

interface DayGrade { day: string; grade: string | null; n: number }

/**
 * Cubetas por día NZ y nota de un huerto desde una fecha. Lo cuenta el servidor
 * (RPC bucket_daily_grades): 14 días son ~40.000 cubetas por huerto y antes se
 * pedían sin paginar → PostgREST devolvía las 1000 más antiguas y la
 * predicción salía con medio día de datos (prueba de carga 2026-10-21).
 */
async function dailyGradeCounts(orchardId: string, sinceIso: string): Promise<DayGrade[]> {
  const { data, error } = await supabase.rpc('bucket_daily_grades', { p_orchard_id: orchardId, p_since: sinceIso });
  if (!error && data) {
    return (data as { day: string; quality_grade: string | null; buckets: number }[]).map(r => ({
      day: r.day,
      grade: r.quality_grade,
      n: Number(r.buckets),
    }));
  }
  // Sin la función en el servidor: lo mismo paginado en el cliente
  const rows = await fetchAllRows<{ scanned_at: string; quality_grade: string | null }>((from, to) =>
    supabase
      .from('bucket_records')
      .select('scanned_at, quality_grade')
      .eq('orchard_id', orchardId)
      .is('deleted_at', null)
      .gte('scanned_at', sinceIso)
      .order('id')
      .range(from, to)
  );
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = `${dateInNZST(r.scanned_at)}|${r.quality_grade ?? ''}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].map(([k, n]) => {
    const [day, grade] = k.split('|');
    return { day, grade: grade || null, n };
  });
}

/** Próximos días a partir de los totales de cada día de cosecha (regresión 40% + media móvil de 3 días 60%) */
function predictYield(dailyTotals: number[]): YieldPrediction[] {
  if (dailyTotals.length < MIN_DAYS) return [];
  const { slope, intercept } = linearRegression(dailyTotals.map((y, x) => ({ x, y })));
  const lastSmoothed = movingAverage(dailyTotals, 3)[dailyTotals.length - 1];
  return Array.from({ length: DAYS_AHEAD }, (_, k) => {
    const i = k + 1;
    const regressionValue = slope * (dailyTotals.length + i - 1) + intercept;
    return {
      date: addDaysYMD(todayNZST(), i),
      predicted_buckets: Math.max(0, Math.round(regressionValue * 0.4 + lastSmoothed * 0.6)),
      // Confidence decreases with distance
      confidence: Math.round(Math.max(0.3, 1 - i * 0.08) * 100) / 100,
    };
  });
}

/** Cómo cambia el % de nota A en los 3 últimos días con cubetas revisadas (las que no tienen nota no cuentan) */
function qualityTrajectory(counts: DayGrade[]): QualityTrajectory | null {
  const byDay = new Map<string, { a: number; graded: number }>();
  for (const c of counts) {
    if (!c.grade) continue;
    const d = byDay.get(c.day) ?? { a: 0, graded: 0 };
    byDay.set(c.day, { a: d.a + (c.grade.toUpperCase() === 'A' ? c.n : 0), graded: d.graded + c.n });
  }
  const recent = [...byDay].sort(([a], [b]) => a.localeCompare(b)).slice(-MIN_DAYS).map(([, d]) => (d.a / d.graded) * 100);
  if (recent.length < MIN_DAYS) return null;
  const delta = recent[MIN_DAYS - 1] - recent[0];
  if (delta > 5) return 'improving';
  return delta < -5 ? 'declining' : 'stable';
}

// =============================================
// SERVICE
// =============================================

export const predictionsService = {
  /** Previsión del huerto. Si no se puede leer, falla: un 0 parecería una previsión. */
  async getDashboard(orchardId: string): Promise<PredictionDashboard> {
    const today = todayNZST();
    const since = addDaysYMD(today, -LOOKBACK_DAYS);
    logger.info(`[Predictions] ${orchardId}, ${DAYS_AHEAD} days ahead`);

    const [allCounts, attendance] = await Promise.all([
      dailyGradeCounts(orchardId, nzMidnight(since)),
      analyticsTrendsRepository.getAttendanceDates(orchardId, since, addDaysYMD(today, -1)),
    ]);

    // Hoy no ha acabado: contarlo como un día entero hundía la previsión
    const counts = allCounts.filter(c => c.day < today);
    const byDay = new Map<string, number>();
    for (const c of counts) if (countsAsBucket({ quality_grade: c.grade })) byDay.set(c.day, (byDay.get(c.day) ?? 0) + c.n);
    const dailyTotals = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([, n]) => n);

    const predictions = predictYield(dailyTotals);
    const total = predictions.reduce((sum, p) => sum + p.predicted_buckets, 0);
    const avgDaily = Math.round(total / DAYS_AHEAD);

    // Gente que haría falta al ritmo real de esos días: cubetas por persona y jornada
    const workdays = new Set(attendance.filter(a => byDay.has(a.date)).map(a => `${a.date}|${a.picker_id}`)).size;
    const perWorkday = workdays > 0 ? dailyTotals.reduce((a, b) => a + b, 0) / workdays : 0;

    return {
      yield_predictions: predictions,
      summary: {
        predicted_total_7d: total,
        avg_daily_yield: avgDaily,
        recommended_crew_size: predictions.length > 0 && perWorkday > 0 ? Math.ceil(avgDaily / perWorkday) : null,
        quality_trajectory: qualityTrajectory(counts),
      },
    };
  },
};
