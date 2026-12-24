/**
 * PredictionsCard — sin poder leer, o sin días suficientes, no hay previsión que enseñar.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';

const getDashboard = vi.hoisted(() => vi.fn());
vi.mock('@/services/predictions.service', () => ({ predictionsService: { getDashboard } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ orchardId: 'o1' }) }));

import PredictionsCard from './PredictionsCard';

const forecast = {
  yield_predictions: [{ date: '2026-10-15', predicted_buckets: 3000, confidence: 0.9 }],
  summary: { predicted_total_7d: 21000, avg_daily_yield: 3000, recommended_crew_size: 20, quality_trajectory: 'improving' },
};

describe('PredictionsCard', () => {
  beforeEach(() => { getDashboard.mockReset(); });

  it('shows the forecast', async () => {
    getDashboard.mockResolvedValue(forecast);
    render(<PredictionsCard setActiveTab={vi.fn()} />);
    expect(await screen.findByText('21,000')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
    expect(screen.getAllByText('Improving').length).toBeGreaterThan(0);
  });

  it('says it could not be read, and retry reads it (it disappeared)', async () => {
    getDashboard.mockRejectedValueOnce(new Error('500')).mockResolvedValue(forecast);
    render(<PredictionsCard setActiveTab={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('21,000')).toBeInTheDocument();
  });

  it('without enough days it says so, with no zeros and no "Stable"', async () => {
    getDashboard.mockResolvedValue({ yield_predictions: [], summary: { predicted_total_7d: 0, avg_daily_yield: 0, recommended_crew_size: null, quality_trajectory: null } });
    const { container } = render(<PredictionsCard setActiveTab={vi.fn()} />);
    expect(await screen.findByText('Not enough harvest days yet for a forecast.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b0\b|Stable/);
  });

  it('what is not known is a dash', async () => {
    getDashboard.mockResolvedValue({ ...forecast, summary: { ...forecast.summary, recommended_crew_size: null, quality_trajectory: null } });
    render(<PredictionsCard setActiveTab={vi.fn()} />);
    await screen.findByText('21,000');
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('Stable')).toBeNull();
  });
});
