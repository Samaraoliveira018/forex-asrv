import { describe, expect, it } from 'vitest';
import { createTrade } from '@asrv/backend';
import { summarizeDashboardTrades } from './dashboardAnalytics';

const trades = [
  createTrade({ id: '1', date: '2026-12-14', asset: 'EURUSD', type: 'Compra', session: 'day', lots: 1, pnl: 40, riskReward: 2 }),
  createTrade({ id: '2', date: '2026-12-14', asset: 'GBPUSD', type: 'Venda', session: 'night', lots: 1, pnl: -20, riskReward: 3 }),
  createTrade({ id: '3', date: '2026-12-15', asset: 'EURUSD', type: 'Compra', session: 'day', lots: 1, pnl: 0 }),
  createTrade({ id: '4', date: '2026-12-16', asset: 'EURUSD', type: 'Venda', session: 'day', lots: 1, pnl: 10, riskReward: 1.5 }),
];

describe('summarizeDashboardTrades', () => {
  it('calcula wins, losses, breakevens, médias e fator de lucro', () => {
    const result = summarizeDashboardTrades(trades, 1000);

    expect(result).toMatchObject({
      total: 4,
      wins: 2,
      losses: 1,
      breakEvens: 1,
      totalPnl: 30,
      grossProfit: 50,
      grossLoss: 20,
      averageWin: 25,
      averageLoss: 20,
      winRateIncludingBreakEven: 50,
      lossRate: 33.33333333333333,
      profitFactor: 2.5,
      averageWinLossRatio: 1.25,
      riskRewardCount: 3,
      winRiskRewardCount: 2,
      lossRiskRewardCount: 1,
      maxWin: 40,
      maxLoss: -20,
      maxDrawdown: 20,
      positiveDays: 2,
      negativeDays: 0,
      flatDays: 1,
      activeDays: 3,
    });
    expect(result.winRate).toBeCloseTo(66.6667, 3);
    expect(result.averageRiskReward).toBeCloseTo(2.1667, 3);
    expect(result.averageWinRiskReward).toBeCloseTo(1.75, 2);
    expect(result.averageLossRiskReward).toBe(3);
    expect(result.maxDrawdownPct).toBeCloseTo(1.9231, 3);
  });

  it('separa o resultado por sessão, dia da semana e ativo', () => {
    const result = summarizeDashboardTrades(trades, 1000);

    expect(result.sessions.find((item) => item.key === 'day')).toMatchObject({
      total: 3,
      wins: 2,
      breakEvens: 1,
      totalPnl: 50,
    });
    expect(result.sessions.find((item) => item.key === 'night')).toMatchObject({
      total: 1,
      losses: 1,
      totalPnl: -20,
    });
    expect(result.weekdays.find((item) => item.label === 'Segunda')).toMatchObject({
      total: 2,
      totalPnl: 20,
    });
    expect(result.assets.find((item) => item.key === 'EURUSD')).toMatchObject({
      total: 3,
      totalPnl: 50,
    });
  });

  it('trata uma amostra vazia sem divisão por zero', () => {
    const result = summarizeDashboardTrades([]);

    expect(result.total).toBe(0);
    expect(result.winRate).toBe(0);
    expect(result.profitFactor).toBe(0);
    expect(result.averageWinLossRatio).toBe(0);
    expect(result.activeDays).toBe(0);
  });
});
