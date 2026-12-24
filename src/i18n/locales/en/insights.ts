import type { TranslationDict } from '../../types';

const insights: TranslationDict = {
    'insights.header': 'Insights & Analytics',
    'insights.subtitle': 'Cost analysis & performance reports · {orchard}',
    'insights.pickers_badge_one': '{n} picker',
    'insights.pickers_badge_other': '{n} pickers',
    // Tabs
    'insights.tabs.analytics': 'Analytics',
    'insights.tabs.report': 'Weekly Report',
    'insights.tabs.fraud': 'Fraud Shield',
    // KPI cards
    'insights.kpi.cost_per_bin': 'COST/BUCKET',
    'insights.kpi.total_bins': 'TOTAL BUCKETS',
    'insights.kpi.total_labour': 'TOTAL LABOUR',
    'insights.kpi.min_wage_topup': 'MIN WAGE TOP-UP',
    // Cost breakdown
    'insights.cost_breakdown.title': 'Cost Breakdown',
    'insights.cost_breakdown.subtitle': 'Piece rate vs minimum wage top-up',
    'insights.cost_breakdown.empty': 'Awaiting scan data',
    'insights.piece_rate.title': 'Piece Rate Earnings',
    'insights.piece_rate.subtitle': 'Performance-based pay',
    'insights.holiday.title': 'Public holiday premium',
    'insights.holiday.subtitle': 'Extra half on piece rate',
    'insights.min_wage.title': 'Minimum Wage Top-Up',
    'insights.min_wage.subtitle': 'Added when the buckets do not reach the minimum',
    // 7-day trend
    'insights.trend.title': 'Cost Per Bucket: 7 Day Trend',
    'insights.trend.subtitle': 'Red dots = above break-even threshold',
    'insights.trend.breakeven': 'Break-even',
    // Team cost
    'insights.team_cost.title': 'Cost Per Team',
    'insights.team_cost.subtitle': 'Lower cost/bucket = more efficient',
    'insights.team_cost.empty': 'No team data yet',
    'insights.team_cost.empty_desc': 'Data appears as pickers submit scans',
    // Efficiency
    'insights.efficient.most.title': 'Most Efficient',
    'insights.efficient.most.subtitle': 'Lowest cost per bucket (NZD)',
    'insights.efficient.most.empty': 'Awaiting harvest data',
    'insights.efficient.least.title': 'Least Efficient',
    'insights.efficient.least.subtitle': 'Highest cost per bucket (NZD)',
    'insights.efficient.least.empty': 'Awaiting harvest data',
    'insights.bins': 'buckets',
    'insights.per_bin': '/bucket',
    // Weekly Report
    'insights.weekly.title': 'Weekly Report',
    'insights.weekly.export': 'Export Report',
    'insights.weekly.team_rankings': 'Team Rankings',
    'insights.weekly.top10': 'Top 10 Pickers',
    'insights.weekly.no_teams': 'No team data',
    'insights.weekly.no_pickers': 'No pickers yet',
    // Weekly report KPI cards
    'insights.weekly.total_bins': 'TOTAL BUCKETS',
    'insights.weekly.total_hours': 'TOTAL HOURS',
    'insights.weekly.total_labour': 'TOTAL LABOUR',
    'insights.weekly.avg_bins_hr': 'AVG BUCKETS/HR',
    'insights.weekly.cost_per_bin': 'COST/BUCKET',
    // Weekly report charts
    'insights.weekly.velocity_title': 'Harvest Velocity',
    'insights.weekly.velocity_subtitle': 'Buckets per day, 7 day trend',
    'insights.weekly.workforce_title': 'Workforce Size',
    'insights.weekly.workforce_subtitle': 'Active pickers per day',
    'insights.weekly.daily_target': 'Daily Target',
    // Suffixes and counts
    'insights.weekly.pickers_suffix': 'pickers',
    'insights.weekly.bins_suffix': 'buckets',
    'insights.weekly.bins_hr_suffix': 'buckets/hr',
    'insights.weekly.pickers_count_one': '{n} picker',
    'insights.weekly.pickers_count_other': '{n} pickers',
    'insights.weekly.bins_count_one': '{n} bucket',
    'insights.weekly.bins_count_other': '{n} buckets',
};

export default insights;
