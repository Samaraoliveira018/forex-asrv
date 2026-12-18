import { isBreakEven, type Trade } from '@asrv/backend';

export interface OutcomeSummary {
  total: number;
  wins: number;
  losses: number;
  breakEvens: number;
  totalPnl: number;
  grossProfit: number;
  grossLoss: number;
  averageWin: number;
  averageLoss: number;
  winRate: number;
  lossRate: number;
  winRateIncludingBreakEven: number;
  profitFactor: number;
  averageWinLossRatio: number;
  averageRiskReward: number;
  riskRewardCount: number;
  averageWinRiskReward: number;
  winRiskRewardCount: number;
  averageLossRiskReward: number;
  lossRiskRewardCount: number;
  maxWin: number;
  maxLoss: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  positiveDays: number;
  negativeDays: number;
  flatDays: number;
  activeDays: number;
}

export interface GroupSummary extends OutcomeSummary {
  key: string;
  label: string;
}

const WEEKDAYS = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;

function summarizeGroup(trades: readonly Trade[], startingBalance = 0): OutcomeSummary {
  const wins = trades.filter((trade) => trade.pnl > 0 && !isBreakEven(trade.pnl));
  const losses = trades.filter((trade) => trade.pnl < 0 && !isBreakEven(trade.pnl));
  const breakEvens = trades.filter((trade) => isBreakEven(trade.pnl));
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl, 0);
  const grossLoss = losses.reduce((sum, trade) => sum + Math.abs(trade.pnl), 0);
  const totalPnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
  const riskRewards = trades.filter((trade) => Number.isFinite(trade.riskReward) && (trade.riskReward ?? 0) > 0);
  const winRiskRewards = wins.filter((trade) => Number.isFinite(trade.riskReward) && (trade.riskReward ?? 0) > 0);
  const lossRiskRewards = losses.filter((trade) => Number.isFinite(trade.riskReward) && (trade.riskReward ?? 0) > 0);

  let equity = startingBalance;
  let peak = startingBalance;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  for (const trade of trades) {
    equity += trade.pnl;
    peak = Math.max(peak, equity);
    const drawdown = peak - equity;
    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown;
      maxDrawdownPct = peak > 0 ? (drawdown / peak) * 100 : 0;
    }
  }

  const dailyPnl = new Map<string, number>();
  for (const trade of trades) {
    dailyPnl.set(trade.date, (dailyPnl.get(trade.date) ?? 0) + trade.pnl);
  }
  const dailyResults = [...dailyPnl.values()];

  return {
    total: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakEvens: breakEvens.length,
    totalPnl,
    grossProfit,
    grossLoss,
    averageWin: wins.length > 0 ? grossProfit / wins.length : 0,
    averageLoss: losses.length > 0 ? grossLoss / losses.length : 0,
    winRate: wins.length + losses.length > 0 ? (wins.length / (wins.length + losses.length)) * 100 : 0,
    lossRate: wins.length + losses.length > 0 ? (losses.length / (wins.length + losses.length)) * 100 : 0,
    winRateIncludingBreakEven: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Number.POSITIVE_INFINITY : 0,
    averageWinLossRatio: wins.length > 0 && losses.length > 0 && grossLoss > 0
      ? (grossProfit / wins.length) / (grossLoss / losses.length)
      : 0,
    averageRiskReward: riskRewards.length > 0
      ? riskRewards.reduce((sum, trade) => sum + (trade.riskReward ?? 0), 0) / riskRewards.length
      : 0,
    riskRewardCount: riskRewards.length,
    averageWinRiskReward: winRiskRewards.length > 0
      ? winRiskRewards.reduce((sum, trade) => sum + (trade.riskReward ?? 0), 0) / winRiskRewards.length
      : 0,
    winRiskRewardCount: winRiskRewards.length,
    averageLossRiskReward: lossRiskRewards.length > 0
      ? lossRiskRewards.reduce((sum, trade) => sum + (trade.riskReward ?? 0), 0) / lossRiskRewards.length
      : 0,
    lossRiskRewardCount: lossRiskRewards.length,
    maxWin: wins.reduce((max, trade) => Math.max(max, trade.pnl), 0),
    maxLoss: losses.reduce((min, trade) => Math.min(min, trade.pnl), 0),
    maxDrawdown,
    maxDrawdownPct,
    positiveDays: dailyResults.filter((pnl) => pnl > 0).length,
    negativeDays: dailyResults.filter((pnl) => pnl < 0).length,
    flatDays: dailyResults.filter((pnl) => pnl === 0).length,
    activeDays: dailyResults.length,
  };
}

export function summarizeDashboardTrades(
  trades: readonly Trade[],
  startingBalance = 0,
): OutcomeSummary & {
  sessions: GroupSummary[];
  weekdays: GroupSummary[];
  assets: GroupSummary[];
} {
  const summary = summarizeGroup(trades, startingBalance);
  const sessions = (['day', 'night'] as const).map((session) => {
    const selected = trades.filter((trade) => trade.session === session);
    return {
      key: session,
      label: session === 'day' ? 'Dia (manhã)' : 'Noite',
      ...summarizeGroup(selected, startingBalance),
    };
  });

  const weekdays = WEEKDAYS.map((label, index) => {
    const selected = trades.filter((trade) => new Date(`${trade.date}T12:00:00Z`).getUTCDay() === index);
    return { key: String(index), label, ...summarizeGroup(selected, startingBalance) };
  });

  const assetNames = [...new Set(trades.map((trade) => trade.asset))];
  const assets = assetNames
    .map((asset) => ({
      key: asset,
      label: asset,
      ...summarizeGroup(trades.filter((trade) => trade.asset === asset), startingBalance),
    }))
    .sort((a, b) => b.totalPnl - a.totalPnl);

  return { ...summary, sessions, weekdays, assets };
}
