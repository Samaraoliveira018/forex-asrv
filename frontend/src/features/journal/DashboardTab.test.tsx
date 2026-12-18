import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createTrade } from '@asrv/backend';
import { emptySnapshot, localToday } from '../../test/fakeBff';
import { DashboardTab } from './DashboardTab';

function renderDashboard() {
  const date = localToday();
  const snapshot = emptySnapshot([
    createTrade({ id: 'win', date, asset: 'EURUSD', type: 'Compra', session: 'day', lots: 1, pnl: 20, riskReward: 2 }),
    createTrade({ id: 'loss', date, asset: 'GBPUSD', type: 'Venda', session: 'night', lots: 1, pnl: -10, riskReward: 3 }),
    createTrade({ id: 'be', date, asset: 'EURUSD', type: 'Compra', session: 'day', lots: 1, pnl: 1 }),
    createTrade({ id: 'be-sl', date, asset: 'USDJPY', type: 'Venda', session: 'night', lots: 1, pnl: 0, breakEvenOutcome: 'sl', notes: 'Retorno à zona de liquidez' }),
    createTrade({ id: 'be-tp', date, asset: 'XAUUSD', type: 'Compra', session: 'day', lots: 1, pnl: 0, breakEvenOutcome: 'tp' }),
  ]);
  render(<DashboardTab snapshot={snapshot} hidden={false} onToggleHidden={vi.fn()} />);
}

describe('DashboardTab', () => {
  it('mostra os filtros e as taxas de win, loss e acerto com BE', () => {
    renderDashboard();

    expect(screen.getByRole('region', { name: 'Filtros do dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Taxa de Win (sem BE)')).toBeInTheDocument();
    expect(screen.getByText('Taxa de Loss (sem BE)')).toBeInTheDocument();
    expect(screen.getByText('Acerto contando BE como erro')).toBeInTheDocument();
  });

  it('mostra o total de BE e separa os que terminaram em SL e TP', () => {
    renderDashboard();
    expect(screen.getByRole('region', { name: 'Desfecho dos breakevens' })).toBeInTheDocument();
    expect(screen.getByText('Total BE')).toBeInTheDocument();
    expect(screen.getByText('BE → SL')).toBeInTheDocument();
    expect(screen.getByText('BE → TP')).toBeInTheDocument();
    expect(screen.getByText('Não informado')).toBeInTheDocument();
  });

  it('lista melhores resultados, piores resultados e estratégias anotadas', async () => {
    renderDashboard();
    const user = userEvent.setup();
    expect(screen.getByRole('region', { name: 'Detalhes das operações' })).toBeInTheDocument();
    expect(screen.getAllByText('EURUSD').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'Piores resultados' }));
    expect(screen.getAllByText('GBPUSD').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'Gatilhos / estratégia' }));
    expect(screen.getByText('Retorno à zona de liquidez')).toBeInTheDocument();
  });

  it('permite alternar a curva do saldo entre diário, semanal e mensal', async () => {
    renderDashboard();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Período do gráfico de saldo'), 'week');
    expect(screen.getByLabelText('Período do gráfico de saldo')).toHaveValue('week');
  });

  it('filtra operações por resultado e abre a personalização', async () => {
    renderDashboard();
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText('Resultado do dashboard'), 'win');
    expect(screen.getByText(/1 operações encontradas/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Personalizar dashboard' }));
    expect(screen.getByRole('region', { name: 'Personalizar dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restaurar padrão' })).toBeInTheDocument();
  });
});
