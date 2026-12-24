/**
 * Lo que enseñan el panel y Análisis un día generado, comparado con un cálculo
 * aparte (src/test/harvestDay.ts). Store y componentes de verdad.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@/test-utils';
import { bucketsOfNZDay } from '@/hooks/useManagerActions';
import { selectTeamLeaders } from '@/services/harvestMetrics/roster';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { CHRISTMAS_DAY, ORDINARY_WORKDAY, setClock } from '@/test/fixedClock';
import { harvestDay, type HarvestDay } from '@/test/harvestDay';
import CostAnalyticsView from './CostAnalyticsView';
import DashboardView from './DashboardView';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/hooks/useAnimatedCounter', () => ({ useAnimatedCounter: (n: number) => n }));
vi.mock('./PredictionsCard', () => ({ default: () => null }));
vi.mock('@/components/common/UnclosedShiftsAlert', () => ({ UnclosedShiftsAlert: () => null }));
vi.mock('@/components/common/RejectedScansAlert', () => ({ default: () => null }));
vi.mock('@/components/charts/TrendLineChart', () => ({ TrendLineChart: () => null }));
vi.mock('@/repositories/analytics-trends.repository', () => ({
  analyticsTrendsRepository: {
    getPayInputs: () => Promise.resolve({ attendance: [], buckets: [] }),
    getDailyAggregates: () => Promise.resolve([]),
  },
}));
vi.mock('@/repositories/piece-rates.repository', () => ({ pieceRatesRepository: { loadRange: () => Promise.resolve([]) } }));

const money = (cents: number, digits = 2) =>
  (cents / 100).toLocaleString('en-NZ', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const DAYS = [
  { name: 'a normal day', now: ORDINARY_WORKDAY, holiday: false },
  { name: 'a public holiday', now: CHRISTMAS_DAY, holiday: true },
];

describe.each(DAYS)('figures on screen: $name', ({ now, holiday }) => {
  let day: HarvestDay;
  let e: HarvestDay['expected'];

  beforeEach(() => {
    setClock(now);
    day = harvestDay(now, { holiday, seed: 11 });
    e = day.expected;
    useHarvestStore.setState({
      crew: day.crew, bucketRecords: day.bucketRecords, buckets: [], settings: day.settings,
      contractRates: day.contractRates, contractsStatus: 'ok',
      orchard: { id: 'o1', name: 'Test Orchard' }, dataStatus: 'ok', blocksStatus: 'ok',
    });
    useHarvestStore.getState().recalculateIntelligence();
  });
  afterEach(() => { vi.useRealTimers(); });

  const dashboard = () => {
    const s = useHarvestStore.getState();
    const today = day.settings.piece_rates?.[0].effectiveDate ?? '';
    render(
      <DashboardView
        stats={s.stats} teamLeaders={selectTeamLeaders(s.crew)} crew={s.crew} presentCount={s.presentCount}
        setActiveTab={vi.fn()} bucketRecords={bucketsOfNZDay(s.bucketRecords, today)}
      />,
    );
  };

  it('dashboard: buckets, pace, cost, people, tons and what is left', () => {
    dashboard();
    const value = (title: string) => {
      const card = screen.getByText(title).closest('div[class*="card-hover"]') as HTMLElement;
      return within(card).getByRole('heading').textContent;
    };
    expect(value('Production')).toBe(String(e.buckets));
    expect(value('Velocity')).toBe(String(Math.round(e.lastTwoHours / 2)));
    expect(value('Est. Cost')).toBe('$' + money(e.total, 0));
    expect(value('Active Crew')).toBe(String(e.working));
    // 25 kg por cubeta: 40 por tonelada, en las toneladas y en lo que falta
    expect(screen.getByText(((e.buckets * 25) / 1000).toFixed(1) + ' / 40 t')).toBeTruthy();
    expect(screen.getByText((1600 - e.buckets).toLocaleString('en-NZ') + ' buckets to goal')).toBeTruthy();
    // El gráfico por horas suma lo mismo que la tarjeta
    expect(screen.getByText('total buckets').previousSibling?.textContent).toBe(String(e.buckets));
  });

  it('dashboard: minimum wage top-up, in total and by team', () => {
    dashboard();
    expect(screen.getByText('$' + money(e.topUp))).toBeTruthy();
    const teams = new Map<string, number>();
    for (const p of e.people) {
      const team = p.teamLeaderId ? 'Leader ' + p.teamLeaderId.slice(2) : 'Unassigned';
      teams.set(team, (teams.get(team) ?? 0) + p.topUp);
    }
    const list = screen.getByText('Top-up by team').parentElement as HTMLElement;
    for (const [team, cents] of teams) {
      expect(within(list).getByText(team).nextSibling?.textContent).toBe('$' + money(cents));
    }
  });

  it('analytics: labour, piece rate, holiday premium and top-up add up', async () => {
    render(<CostAnalyticsView />);
    const kpi = async (label: string) =>
      (await screen.findByText(label)).closest('.dash-card-enter')?.querySelector('p')?.textContent;
    expect(await kpi('TOTAL BUCKETS')).toBe(String(e.buckets));
    expect(await kpi('TOTAL LABOUR')).toBe('$' + money(e.total, 0));
    expect(await kpi('MIN WAGE TOP-UP')).toBe('$' + money(e.topUp, 0));
    expect(await kpi('COST/BUCKET')).toBe('$' + (e.total / 100 / e.buckets).toFixed(2));
    const part = (label: string) =>
      screen.queryAllByText(label).map(n => n.closest('.rounded-xl')?.lastElementChild?.textContent);
    expect(part('Piece Rate Earnings')).toContain('$' + money(e.piece, 0));
    expect(part('Minimum Wage Top-Up')).toContain('$' + money(e.topUp, 0));
    expect(part('Public holiday premium')).toEqual(holiday ? ['$' + money(e.premium, 0)] : []);
  });
});
