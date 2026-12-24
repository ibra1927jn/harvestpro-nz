/**
 * Tests for predictions.service.ts
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useFixedClock } from '@/test/fixedClock';
import { addDaysYMD, nzMidnight, todayNZST } from '@/utils/nzst';

const { rpc, fetchAllRows, getAttendanceDates } = vi.hoisted(() => ({ rpc: vi.fn(), fetchAllRows: vi.fn(), getAttendanceDates: vi.fn() }));
vi.mock('@/services/supabase', () => ({ supabase: { rpc } }));
vi.mock('@/utils/fetchAllRows', () => ({ fetchAllRows }));
vi.mock('@/repositories/analytics-trends.repository', () => ({ analyticsTrendsRepository: { getAttendanceDates } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { predictionsService } from '@/services/predictions.service';

/** Cubetas por nota de hace `ago` días (hora NZ) */
const day = (ago: number, grades: Record<string, number>) =>
  Object.entries(grades).map(([g, buckets]) => ({ day: addDaysYMD(todayNZST(), -ago), quality_grade: g === 'none' ? null : g, buckets }));
const people = (ago: number, n: number) => Array.from({ length: n }, (_, i) => ({ date: addDaysYMD(todayNZST(), -ago), picker_id: `p${i}` }));
const serverSays = (...days: ReturnType<typeof day>[]) => rpc.mockResolvedValue({ data: days.flat(), error: null });

describe('predictions.service', () => {
  useFixedClock();
  beforeEach(() => {
    vi.clearAllMocks();
    getAttendanceDates.mockResolvedValue([]);
  });

  it('a steady harvest of 3,000 a day keeps 3,000, from the per-day counts of the server', async () => {
    serverSays(day(3, { A: 3000 }), day(2, { A: 2000, B: 1000 }), day(1, { A: 3000 }));
    const { yield_predictions, summary } = await predictionsService.getDashboard('o1');
    // El día entero, no desde esta misma hora de hace 14 días
    expect(rpc).toHaveBeenCalledExactlyOnceWith('bucket_daily_grades', { p_orchard_id: 'o1', p_since: nzMidnight(addDaysYMD(todayNZST(), -14)) });
    expect(yield_predictions.map(p => p.predicted_buckets)).toEqual(Array(7).fill(3000));
    expect(yield_predictions[0].date).toBe(addDaysYMD(todayNZST(), 1));
    expect(summary).toMatchObject({ predicted_total_7d: 21000, avg_daily_yield: 3000 });
  });

  it('today is not over: its half day does not bring the forecast down', async () => {
    serverSays(day(3, { A: 3000 }), day(2, { A: 3000 }), day(1, { A: 3000 }), day(0, { A: 200 }));
    expect((await predictionsService.getDashboard('o1')).summary.avg_daily_yield).toBe(3000);
  });

  it('rejected buckets are not harvest', async () => {
    serverSays(day(3, { A: 100, reject: 900 }), day(2, { A: 100 }), day(1, { A: 100 }));
    expect((await predictionsService.getDashboard('o1')).summary.avg_daily_yield).toBe(100);
  });

  it('with fewer than three complete days there is no forecast (it said 0 buckets and 1 person)', async () => {
    serverSays(day(2, { A: 3000 }), day(1, { A: 3000 }), day(0, { A: 3000 }));
    const { yield_predictions, summary } = await predictionsService.getDashboard('o1');
    expect(yield_predictions).toEqual([]);
    expect(summary).toMatchObject({ recommended_crew_size: null, quality_trajectory: null });
  });

  it('the crew needed comes from what each person really picked those days, not from 80 a day', async () => {
    serverSays(day(3, { A: 900 }), day(2, { A: 900 }), day(1, { A: 900 }));
    // 2.700 cubetas entre 60 jornadas = 45 por persona → 900 / 45 = 20 personas
    getAttendanceDates.mockResolvedValue([...people(3, 20), ...people(2, 20), ...people(1, 20), ...people(1, 5)]);
    expect((await predictionsService.getDashboard('o1')).summary.recommended_crew_size).toBe(20);
    getAttendanceDates.mockResolvedValue([]);
    expect((await predictionsService.getDashboard('o1')).summary.recommended_crew_size).toBeNull();
  });

  it('the quality trend looks only at graded buckets: ungraded is not rejected', async () => {
    serverSays(day(3, { A: 50, none: 50 }), day(2, { A: 30, none: 70 }), day(1, { A: 10, none: 900 }));
    expect((await predictionsService.getDashboard('o1')).summary.quality_trajectory).toBe('stable');
    serverSays(day(3, { A: 90, B: 10 }), day(2, { A: 80, B: 20 }), day(1, { A: 60, B: 30, reject: 10 }));
    expect((await predictionsService.getDashboard('o1')).summary.quality_trajectory).toBe('declining');
    serverSays(day(3, { none: 90 }), day(2, { none: 80 }), day(1, { A: 60 }));
    expect((await predictionsService.getDashboard('o1')).summary.quality_trajectory).toBeNull();
  });

  it('a failed read is a failure, not a forecast of zero', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: '500' } });
    fetchAllRows.mockRejectedValue(new Error('500'));
    await expect(predictionsService.getDashboard('o1')).rejects.toThrow('500');
  });
});
