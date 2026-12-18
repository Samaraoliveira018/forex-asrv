import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { isBreakEven, type Trade, type JournalSnapshot } from '@asrv/backend';
import { EquityChart } from './charts';
import { formatDate, money, signedMoney, today } from './format';
import { summarizeDashboardTrades } from './dashboardAnalytics';

type Period = 'all' | 'today' | 'week' | '7d' | '30d' | 'month' | 'custom';
type SessionFilter = 'all' | 'day' | 'night';
type ResultFilter = 'all' | 'win' | 'loss' | 'be';
type DashboardCardId = 'goal' | 'balance' | 'activity' | 'recovery' | 'winLoss' | 'riskReturn' | 'drawdown' | 'consistency' | 'discipline' | 'sessions' | 'weekdays' | 'assets' | 'equity';
type DetailsTab = 'best' | 'worst' | 'triggers';
type EquityPeriod = 'day' | 'week' | 'month';

interface DashboardCardConfig {
  id: DashboardCardId;
  visible: boolean;
  size: 1 | 2;
}

const LAYOUT_KEY = 'asrv-dashboard-layout-v1';
const GOAL_KEY = 'asrv-dashboard-goal-v1';
const CARD_LABELS: Record<DashboardCardId, string> = {
  goal: 'Meta do capital',
  balance: 'Saldo total',
  activity: 'Operações por período',
  recovery: 'Recuperação',
  winLoss: 'Ganho/Perda média',
  riskReturn: 'Risco/Retorno',
  drawdown: 'Drawdown',
  consistency: 'Consistência',
  discipline: 'Disciplina do plano',
  sessions: 'Sessões de mercado',
  weekdays: 'Análise por dia da semana',
  assets: 'Desempenho por ativo',
  equity: 'Evolução do resultado',
};
const DEFAULT_LAYOUT: DashboardCardConfig[] = [
  { id: 'goal', visible: true, size: 1 },
  { id: 'balance', visible: true, size: 1 },
  { id: 'activity', visible: true, size: 1 },
  { id: 'recovery', visible: true, size: 1 },
  { id: 'winLoss', visible: true, size: 1 },
  { id: 'riskReturn', visible: true, size: 1 },
  { id: 'drawdown', visible: true, size: 1 },
  { id: 'consistency', visible: true, size: 1 },
  { id: 'discipline', visible: true, size: 1 },
  { id: 'sessions', visible: true, size: 1 },
  { id: 'weekdays', visible: true, size: 2 },
  { id: 'assets', visible: true, size: 2 },
  { id: 'equity', visible: true, size: 2 },
];
const SELECT_CLASS = 'mt-1 w-full rounded-lg border border-[#34384a] bg-[#11131c] px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-blue-400';

export function DashboardTab({
  snapshot,
  hidden,
  onToggleHidden,
}: {
  snapshot: JournalSnapshot;
  hidden: boolean;
  onToggleHidden: () => void;
}) {
  const [period, setPeriod] = useState<Period>('all');
  const [asset, setAsset] = useState('all');
  const [session, setSession] = useState<SessionFilter>('all');
  const [result, setResult] = useState<ResultFilter>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [customizing, setCustomizing] = useState(false);
  const [draggingId, setDraggingId] = useState<DashboardCardId | null>(null);
  const [layout, setLayout] = useState<DashboardCardConfig[]>(readLayout);
  const [goalDraft, setGoalDraft] = useState(readGoal);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>('best');
  const [equityPeriod, setEquityPeriod] = useState<EquityPeriod>('day');
  const [selectedScreenshot, setSelectedScreenshot] = useState<string | null>(null);

  useEffect(() => {
    try { window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch { /* preferência local */ }
  }, [layout]);

  useEffect(() => {
    try {
      if (goalDraft.trim()) window.localStorage.setItem(GOAL_KEY, goalDraft);
      else window.localStorage.removeItem(GOAL_KEY);
    } catch { /* meta disponível durante esta sessão */ }
  }, [goalDraft]);

  const todayISO = today();
  const range = resolveRange(period, todayISO, customStart, customEnd);
  const assetOptions = useMemo(
    () => [...new Set(snapshot.trades.map((trade) => trade.asset))].sort(),
    [snapshot.trades],
  );
  const filteredTrades = useMemo(
    () => snapshot.trades.filter((trade) => {
      if (range.start && trade.date < range.start) return false;
      if (range.end && trade.date > range.end) return false;
      if (asset !== 'all' && trade.asset !== asset) return false;
      if (session !== 'all' && trade.session !== session) return false;
      if (result === 'win' && !(trade.pnl >= 2)) return false;
      if (result === 'loss' && !(trade.pnl <= -2)) return false;
      if (result === 'be' && !(Math.abs(trade.pnl) < 2)) return false;
      return true;
    }),
    [snapshot.trades, range.start, range.end, asset, session, result],
  );

  const openingBalance = range.start
    ? snapshot.initialBalance + snapshot.trades.filter((trade) => trade.date < range.start).reduce((sum, trade) => sum + trade.pnl, 0)
    : snapshot.initialBalance;
  const analytics = useMemo(
    () => summarizeDashboardTrades(filteredTrades, openingBalance),
    [filteredTrades, openingBalance],
  );
  const breakEvenTrades = filteredTrades.filter((trade) => isBreakEven(trade.pnl));
  const breakEvenToStop = breakEvenTrades.filter((trade) => trade.breakEvenOutcome === 'sl').length;
  const breakEvenToTake = breakEvenTrades.filter((trade) => trade.breakEvenOutcome === 'tp').length;
  const breakEvenUnclassified = breakEvenTrades.length - breakEvenToStop - breakEvenToTake;
  const bestTrades = [...filteredTrades].filter((trade) => !isBreakEven(trade.pnl)).sort((a, b) => b.pnl - a.pnl).slice(0, 5);
  const worstTrades = [...filteredTrades].filter((trade) => !isBreakEven(trade.pnl)).sort((a, b) => a.pnl - b.pnl).slice(0, 5);
  const triggerTrades = [...filteredTrades].filter((trade) => trade.notes.trim()).sort((a, b) => b.date.localeCompare(a.date));
  const equityTrades = useMemo(() => groupTradesByPeriod(filteredTrades, equityPeriod), [filteredTrades, equityPeriod]);
  const currentCapital = snapshot.stats.balance;
  const goal = Number(goalDraft.replace(',', '.'));
  const hasGoal = goalDraft.trim() !== '' && Number.isFinite(goal) && goal > 0;
  const goalProgress = hasGoal ? Math.max(0, Math.min(100, (currentCapital / goal) * 100)) : 0;
  const weekStart = startOfWeek(todayISO);
  const monthStart = todayISO.slice(0, 7) + '-01';
  const periodPlans = snapshot.dailyPlans.filter((plan) => (!range.start || plan.date >= range.start) && (!range.end || plan.date <= range.end));
  const evaluatedPlans = periodPlans.filter((plan) => typeof plan.answers.riskFollowed === 'boolean' && typeof plan.answers.planFollowed === 'boolean');
  const followedPlans = evaluatedPlans.filter((plan) => plan.answers.riskFollowed === true && plan.answers.planFollowed === true).length;
  const planAdherence = evaluatedPlans.length ? (followedPlans / evaluatedPlans.length) * 100 : null;
  const activity = {
    today: filteredTrades.filter((trade) => trade.date === todayISO).length,
    week: filteredTrades.filter((trade) => trade.date >= weekStart && trade.date <= todayISO).length,
    month: filteredTrades.filter((trade) => trade.date >= monthStart && trade.date <= todayISO).length,
  };

  function moveCard(id: DashboardCardId, direction: -1 | 1) {
    setLayout((current) => {
      const from = current.findIndex((item) => item.id === id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      if (!item) return current;
      next.splice(to, 0, item);
      return next;
    });
  }

  function reorderCards(source: DashboardCardId, target: DashboardCardId) {
    if (source === target) return;
    setLayout((current) => {
      const next = [...current];
      const from = next.findIndex((item) => item.id === source);
      const to = next.findIndex((item) => item.id === target);
      if (from < 0 || to < 0) return current;
      const [item] = next.splice(from, 1);
      if (!item) return current;
      next.splice(to, 0, item);
      return next;
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, target: DashboardCardId) {
    event.preventDefault();
    if (draggingId) reorderCards(draggingId, target);
    setDraggingId(null);
  }

  function toggleCard(id: DashboardCardId) {
    setLayout((current) => current.map((item) => item.id === id ? { ...item, visible: !item.visible } : item));
  }

  function resizeCard(id: DashboardCardId, size: 1 | 2) {
    setLayout((current) => current.map((item) => item.id === id ? { ...item, size } : item));
  }

  function restoreLayout() {
    setLayout(DEFAULT_LAYOUT.map((item) => ({ ...item })));
  }

  function renderCard(id: DashboardCardId): ReactNode {
    switch (id) {
      case 'balance':
        return (
          <Panel title="Saldo total" subtitle="Resumo do capital inicial e do resultado acumulado no diário inteiro.">
            <div className="rounded-lg bg-[#11131c] p-3"><p className="text-xs text-slate-400">Capital atual</p><p className="mt-1 text-2xl font-bold text-emerald-200">{money(currentCapital, hidden)}</p></div>
            <div className="grid grid-cols-2 gap-3"><Metric label="Capital inicial" value={money(snapshot.initialBalance, hidden)} /><Metric label="Resultado acumulado" value={signedMoney(snapshot.stats.totalPnl, hidden)} tone={toneClass(snapshot.stats.totalPnl)} /></div>
          </Panel>
        );

      case 'goal':
        return (
          <Panel title="Meta do capital" subtitle="Acompanhe o progresso em relação à meta que você definir.">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-xs text-slate-400">Capital atual</p><p className="mt-1 text-2xl font-bold text-white">{money(currentCapital, hidden)}</p></div>
              <label className="min-w-36 flex-1 text-xs text-slate-400 sm:max-w-44">Meta de capital
                <input aria-label="Meta de capital" type="number" min="0" step="0.01" placeholder="Ex.: 500" value={goalDraft} onChange={(event) => setGoalDraft(event.target.value)} className={SELECT_CLASS} />
              </label>
            </div>
            {hasGoal ? <>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#303344]"><div className="h-full rounded-full bg-blue-400 transition-all" style={{ width: goalProgress + '%' }} /></div>
              <div className="flex justify-between gap-2 text-xs"><span className="font-semibold text-blue-300">{hidden ? '••••••' : formatPercent(goalProgress)} concluído</span><span className="text-slate-400">{hidden ? '••••••' : money(Math.max(0, goal - currentCapital)) + ' restantes'}</span></div>
            </> : <p className="text-sm text-slate-400">Digite sua meta para visualizar a barra de progresso.</p>}
          </Panel>
        );

      case 'activity':
        return (
          <Panel title="Operações por período" subtitle="Quantidade de operações dentro dos filtros selecionados.">
            <div className="grid grid-cols-3 gap-2 text-center"><CountTile label="Hoje" value={activity.today} /><CountTile label="Semana" value={activity.week} /><CountTile label="Mês" value={activity.month} /></div>
            <p className="text-xs text-slate-500">{analytics.total} operações no período filtrado.</p>
          </Panel>
        );

      case 'recovery': {
        const returnPct = openingBalance > 0 ? (analytics.totalPnl / openingBalance) * 100 : 0;
        return (
          <Panel title="Recuperação" subtitle="Resultado líquido das operações filtradas.">
            <p className={'text-2xl font-bold ' + toneClass(analytics.totalPnl)}>{signedMoney(analytics.totalPnl, hidden)}</p>
            <div className="grid grid-cols-2 gap-3">
              <Metric label="Retorno sobre saldo de abertura" value={hidden ? '••••••' : formatPercent(returnPct)} tone={toneClass(analytics.totalPnl)} />
              <Metric label="Fator de lucro" value={formatFactor(analytics.profitFactor)} />
            </div>
          </Panel>
        );
      }

      case 'winLoss':
        return (
          <Panel title="Ganho/Perda média" subtitle="Compara quanto você ganha, em média, quando acerta e quanto perde quando erra.">
            <div className="grid grid-cols-2 gap-3"><Metric label="Ganho médio (Win)" value={money(analytics.averageWin, hidden)} tone="text-emerald-300" /><Metric label="Perda média (Loss)" value={hidden ? '••••••' : '− ' + money(analytics.averageLoss)} tone="text-rose-300" /></div>
            <div className="rounded-lg bg-[#11131c] p-3"><p className="text-xs text-slate-400">Relação entre ganho médio e perda média</p><p className="mt-1 text-xl font-bold text-white">{analytics.averageWinLossRatio > 0 ? analytics.averageWinLossRatio.toFixed(2).replace('.', ',') + ' : 1' : '—'}</p></div>
          </Panel>
        );

      case 'riskReturn':
        return (
          <Panel title="Risco/Retorno" subtitle="Usa o R/R informado ao registrar a operação; não representa o retorno realizado.">
            <Metric label="R/R médio informado" value={analytics.riskRewardCount ? formatRR(analytics.averageRiskReward) : 'Sem registros'} />
            <div className="grid grid-cols-2 gap-3"><Metric label={'Em Wins (' + analytics.winRiskRewardCount + ')'} value={analytics.winRiskRewardCount ? formatRR(analytics.averageWinRiskReward) : '—'} tone="text-emerald-300" /><Metric label={'Em Losses (' + analytics.lossRiskRewardCount + ')'} value={analytics.lossRiskRewardCount ? formatRR(analytics.averageLossRiskReward) : '—'} tone="text-rose-300" /></div>
            <p className="text-xs text-slate-500">Taxa de acerto do filtro: {formatPercent(analytics.winRate)}, sem contar breakevens.</p>
          </Panel>
        );

      case 'drawdown':
        return (
          <Panel title="Drawdown" subtitle="Maior queda do saldo a partir de um pico, dentro das operações filtradas.">
            <p className="text-2xl font-bold text-rose-300">{hidden ? '••••••' : '− ' + money(analytics.maxDrawdown)}</p>
            <div className="grid grid-cols-2 gap-3"><Metric label="Queda máxima" value={hidden ? '••••••' : formatPercent(analytics.maxDrawdownPct)} tone="text-rose-300" /><Metric label="Maior perda em uma operação" value={analytics.maxLoss < 0 ? signedMoney(analytics.maxLoss, hidden) : '—'} tone="text-rose-300" /></div>
          </Panel>
        );

      case 'consistency':
        return (
          <Panel title="Consistência" subtitle="Cada dia operado é contado uma única vez, pelo resultado líquido do dia.">
            <div className="flex items-end justify-between gap-3"><div><p className="text-xs text-slate-400">Dias positivos</p><p className="text-3xl font-bold text-emerald-300">{analytics.positiveDays}/{analytics.activeDays}</p></div><p className="text-2xl font-bold text-white">{analytics.activeDays ? formatPercent((analytics.positiveDays / analytics.activeDays) * 100) : '—'}</p></div>
            <div className="grid grid-cols-3 gap-2 text-center"><CountTile label="Positivos" value={analytics.positiveDays} tone="success" /><CountTile label="Negativos" value={analytics.negativeDays} tone="danger" /><CountTile label="Neutros" value={analytics.flatDays} /></div>
          </Panel>
        );

      case 'discipline':
        return (
          <Panel title="Disciplina do plano" subtitle="Considera os checklists em que você marcou tanto a gestão de risco quanto o plano operacional.">
            <div className="grid grid-cols-2 gap-3">
              <Metric label="Ofensiva atual" value={snapshot.discipline.streak + ' dias'} tone="text-violet-300" />
              <Metric label="Aderência ao plano" value={planAdherence === null ? 'Sem dados' : formatPercent(planAdherence)} tone={planAdherence === null || planAdherence >= 80 ? 'text-emerald-300' : 'text-amber-300'} />
            </div>
            <p className="text-xs text-slate-500">{evaluatedPlans.length ? followedPlans + ' de ' + evaluatedPlans.length + ' checklists avaliados com os dois itens respeitados.' : 'Preencha os campos “Respeitei meu gerenciamento de risco” e “Segui meu plano operacional” no checklist para calcular este indicador.'}</p>
          </Panel>
        );

      case 'sessions':
        return (
          <Panel title="Sessões de mercado" subtitle="Seu diário registra as sessões Dia (manhã) e Noite.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {analytics.sessions.map((item) => <div key={item.key} className="rounded-lg border border-[#303344] bg-[#11131c] p-3">
                <p className="font-semibold text-white">{item.label}</p><p className="mt-2 text-sm text-slate-300">{item.total} operações · {formatPercent(item.winRate)} de acerto</p><p className={'mt-1 font-semibold ' + toneClass(item.totalPnl)}>{signedMoney(item.totalPnl, hidden)}</p><p className="mt-1 text-xs text-slate-500">{item.wins} Win · {item.losses} Loss · {item.breakEvens} BE</p>
              </div>)}
            </div>
          </Panel>
        );

      case 'weekdays': {
        const days = analytics.weekdays.filter((item) => item.total > 0).sort((a, b) => b.totalPnl - a.totalPnl);
        const best = days[0];
        return (
          <Panel title="Análise por dia da semana" subtitle="Veja em quais dias suas operações têm melhor resultado.">
            {best ? <div className="mb-3 rounded-lg bg-[#11131c] p-3"><p className="text-xs text-slate-400">Melhor dia no filtro</p><p className="mt-1 font-bold text-white">{best.label} <span className={toneClass(best.totalPnl)}>{signedMoney(best.totalPnl, hidden)}</span></p></div> : null}
            <div className="space-y-2">{days.length ? days.map((item) => <div key={item.key} className="flex items-center justify-between gap-3 border-b border-[#2e3142] pb-2 text-sm last:border-0"><span className="font-medium text-slate-200">{item.label} <span className="text-xs text-slate-500">({item.total} ops)</span></span><span className={'font-semibold ' + toneClass(item.totalPnl)}>{signedMoney(item.totalPnl, hidden)}</span></div>) : <EmptyMessage>Sem operações neste período.</EmptyMessage>}</div>
          </Panel>
        );
      }

      case 'assets':
        return (
          <Panel title="Desempenho por ativo" subtitle="Resultado líquido e taxa de acerto de cada ativo.">
            <div className="space-y-2">{analytics.assets.length ? analytics.assets.slice(0, 8).map((item) => <div key={item.key} className="flex items-center justify-between gap-3 border-b border-[#2e3142] pb-2 last:border-0">
              <div className="min-w-0"><p className="truncate font-semibold text-white">{item.label}</p><p className="text-xs text-slate-500">{item.total} ops · {item.wins} Win · {item.losses} Loss · {item.breakEvens} BE · {formatPercent(item.winRate)}</p></div>
              <p className={'shrink-0 text-sm font-semibold ' + toneClass(item.totalPnl)}>{signedMoney(item.totalPnl, hidden)}</p>
            </div>) : <EmptyMessage>Sem operações neste período.</EmptyMessage>}</div>
          </Panel>
        );

      case 'equity':
        return <Panel title="Evolução do saldo" subtitle="A curva começa no capital de abertura do período e soma os resultados das operações.">
          <label className="block max-w-48 text-xs font-semibold text-slate-300">Visualização<select aria-label="Período do gráfico de saldo" className={SELECT_CLASS} value={equityPeriod} onChange={(event) => setEquityPeriod(event.target.value as EquityPeriod)}><option value="day">Diário</option><option value="week">Semanal</option><option value="month">Mensal</option></select></label>
          <EquityChart initialBalance={openingBalance} trades={equityTrades} hidden={hidden} />
        </Panel>;
    }
  }

  const visibleCards = layout.filter((item) => item.visible);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="asrv-page-title">Dashboard Geral</h1><p className="asrv-page-subtitle">Visão geral das suas operações, resultados e disciplina.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border border-[#34384a] px-3 py-2 text-sm text-slate-300 hover:bg-[#222635]" onClick={onToggleHidden}><i className={'fa-solid ' + (hidden ? 'fa-eye' : 'fa-eye-slash') + ' mr-2'} aria-hidden="true" />{hidden ? 'Mostrar valores' : 'Ocultar valores'}</button>
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500" onClick={() => setCustomizing((value) => !value)}><i className="fa-solid fa-sliders mr-2" aria-hidden="true" />{customizing ? 'Fechar personalização' : 'Personalizar dashboard'}</button>
        </div>
      </div>

      <section className="rounded-xl border border-[#2e3142] bg-[#181b27] p-4" aria-label="Filtros do dashboard">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-white">Filtrar dashboard</h2><p className="text-xs text-slate-400">Os filtros são aplicados aos indicadores e gráficos em tempo real.</p></div>
          <button type="button" className="text-sm text-blue-300 hover:text-blue-200" onClick={() => { setPeriod('all'); setAsset('all'); setSession('all'); setResult('all'); setCustomStart(''); setCustomEnd(''); }}>Limpar filtros</button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-semibold text-slate-300">Período<select aria-label="Período do dashboard" className={SELECT_CLASS} value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="all">Todo o período</option><option value="today">Hoje</option><option value="week">Esta semana</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option><option value="month">Este mês</option><option value="custom">Personalizado</option></select></label>
          <label className="text-xs font-semibold text-slate-300">Ativo<select aria-label="Ativo do dashboard" className={SELECT_CLASS} value={asset} onChange={(event) => setAsset(event.target.value)}><option value="all">Todos os ativos</option>{assetOptions.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-300">Sessão<select aria-label="Sessão do dashboard" className={SELECT_CLASS} value={session} onChange={(event) => setSession(event.target.value as SessionFilter)}><option value="all">Todas as sessões</option><option value="day">Dia (manhã)</option><option value="night">Noite</option></select></label>
          <label className="text-xs font-semibold text-slate-300">Resultado<select aria-label="Resultado do dashboard" className={SELECT_CLASS} value={result} onChange={(event) => setResult(event.target.value as ResultFilter)}><option value="all">Todos os resultados</option><option value="win">Win</option><option value="loss">Loss</option><option value="be">Break Even</option></select></label>
        </div>
        {period === 'custom' ? <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-300">Data inicial<input aria-label="Data inicial do dashboard" type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} className={SELECT_CLASS} /></label>
          <label className="text-xs font-semibold text-slate-300">Data final<input aria-label="Data final do dashboard" type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} className={SELECT_CLASS} /></label>
        </div> : null}
        <p className="mt-3 text-xs text-slate-500">{filteredTrades.length} operações encontradas{range.start || range.end ? ' no período selecionado' : ''}.</p>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6" aria-label="Resumo do dashboard">
        <SummaryTile label="Operações" value={String(analytics.total)} detail={analytics.wins + ' Win · ' + analytics.losses + ' Loss · ' + analytics.breakEvens + ' BE'} />
        <SummaryTile label="Taxa de Win (sem BE)" value={formatPercent(analytics.winRate)} detail={analytics.wins + ' acertos em ' + (analytics.wins + analytics.losses) + ' operações decididas'} tone="text-emerald-300" />
        <SummaryTile label="Taxa de Loss (sem BE)" value={formatPercent(analytics.lossRate)} detail={analytics.losses + ' perdas em ' + (analytics.wins + analytics.losses) + ' operações decididas'} tone="text-rose-300" />
        <SummaryTile label="Acerto contando BE como erro" value={formatPercent(analytics.winRateIncludingBreakEven)} detail={analytics.wins + ' vitórias ÷ todas as operações'} tone="text-emerald-300" />
        <SummaryTile label="Resultado líquido" value={signedMoney(analytics.totalPnl, hidden)} detail={hidden ? '••••••' : formatPercent(openingBalance > 0 ? (analytics.totalPnl / openingBalance) * 100 : 0) + ' sobre o saldo de abertura'} tone={toneClass(analytics.totalPnl)} />
        <SummaryTile label="Fator de lucro" value={formatFactor(analytics.profitFactor)} detail="Ganhos brutos ÷ perdas brutas" />
      </section>

      <section className="rounded-xl border border-[#2e3142] bg-[#181b27] p-4" aria-label="Desfecho dos breakevens">
        <div className="mb-3"><h2 className="font-semibold text-white">O que aconteceu depois do BE?</h2><p className="mt-1 text-xs text-slate-400">Classifique o resultado ao editar uma operação com breakeven. Registros antigos ficam como não informados.</p></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label="Total BE" value={String(breakEvenTrades.length)} tone="text-amber-300" />
          <Metric label="BE → SL" value={String(breakEvenToStop)} tone="text-rose-300" />
          <Metric label="BE → TP" value={String(breakEvenToTake)} tone="text-emerald-300" />
          <Metric label="Não informado" value={String(breakEvenUnclassified)} />
        </div>
      </section>

      {customizing ? <section className="rounded-xl border border-[#34384a] bg-[#181b27] p-4" aria-label="Personalizar dashboard">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-white">Personalizar dashboard</h2><p className="text-xs text-slate-400">Arraste para reorganizar, escolha o tamanho e controle a visibilidade dos cards.</p></div>
          <button type="button" className="rounded-lg border border-[#34384a] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-[#222635]" onClick={restoreLayout}><i className="fa-solid fa-rotate-left mr-2" aria-hidden="true" />Restaurar padrão</button>
        </div>
        <div className="space-y-2">{layout.map((item, index) => <div key={item.id} draggable onDragStart={(event) => { event.dataTransfer.setData('text/plain', item.id); event.dataTransfer.effectAllowed = 'move'; setDraggingId(item.id); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => handleDrop(event, item.id)} onDragEnd={() => setDraggingId(null)} className={'flex flex-wrap items-center gap-3 rounded-lg border border-[#34384a] bg-[#11131c] p-3 ' + (draggingId === item.id ? 'opacity-50' : '')}>
          <span className="cursor-grab text-slate-500" aria-hidden="true"><i className="fa-solid fa-grip-vertical" /></span><span className={'min-w-0 flex-1 text-sm font-semibold ' + (item.visible ? 'text-slate-100' : 'text-slate-500')}>{CARD_LABELS[item.id]}</span>
          <div className="flex items-center gap-1"><button type="button" aria-label={'Tamanho 1 para ' + CARD_LABELS[item.id]} aria-pressed={item.size === 1} className={'rounded px-2.5 py-1 text-xs font-bold ' + (item.size === 1 ? 'bg-blue-600 text-white' : 'bg-[#303344] text-slate-300')} onClick={() => resizeCard(item.id, 1)}>1</button><button type="button" aria-label={'Tamanho 2 para ' + CARD_LABELS[item.id]} aria-pressed={item.size === 2} className={'rounded px-2.5 py-1 text-xs font-bold ' + (item.size === 2 ? 'bg-blue-600 text-white' : 'bg-[#303344] text-slate-300')} onClick={() => resizeCard(item.id, 2)}>2</button></div>
          <button type="button" aria-label={item.visible ? 'Ocultar ' + CARD_LABELS[item.id] : 'Mostrar ' + CARD_LABELS[item.id]} className="rounded p-2 text-blue-300 hover:bg-[#222635]" onClick={() => toggleCard(item.id)}><i className={'fa-solid ' + (item.visible ? 'fa-eye' : 'fa-eye-slash')} aria-hidden="true" /></button>
          <div className="flex gap-1"><button type="button" aria-label={'Mover ' + CARD_LABELS[item.id] + ' para cima'} disabled={index === 0} className="rounded px-2 py-1 text-xs text-slate-300 hover:bg-[#222635] disabled:opacity-30" onClick={() => moveCard(item.id, -1)}>↑</button><button type="button" aria-label={'Mover ' + CARD_LABELS[item.id] + ' para baixo'} disabled={index === layout.length - 1} className="rounded px-2 py-1 text-xs text-slate-300 hover:bg-[#222635] disabled:opacity-30" onClick={() => moveCard(item.id, 1)}>↓</button></div>
        </div>)}</div>
      </section> : null}

      {visibleCards.length ? <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores personalizáveis">
        {visibleCards.map((item) => <div key={item.id} className={item.size === 2 ? 'md:col-span-2 xl:col-span-4' : 'md:col-span-1 xl:col-span-2'}>{renderCard(item.id)}</div>)}
      </section> : <section className="rounded-xl border border-[#2e3142] bg-[#181b27] p-6 text-center"><p className="text-sm text-slate-300">Todos os cards estão ocultos.</p><button type="button" className="mt-2 text-sm font-semibold text-blue-300" onClick={restoreLayout}>Restaurar dashboard</button></section>}

      <section className="rounded-xl border border-[#2e3142] bg-[#181b27] p-4" aria-label="Detalhes das operações">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Detalhes das operações</h2><p className="mt-1 text-xs text-slate-400">Melhores e piores resultados, além das estratégias anotadas nas operações.</p></div>
          <div className="flex flex-wrap gap-1 rounded-lg border border-[#34384a] bg-[#11131c] p-1" role="tablist" aria-label="Tipo de detalhe">
            <button type="button" role="tab" aria-selected={detailsTab === 'best'} className={'rounded-md px-3 py-2 text-xs font-semibold ' + (detailsTab === 'best' ? 'bg-emerald-900/60 text-emerald-200' : 'text-slate-300')} onClick={() => setDetailsTab('best')}>Melhores resultados</button>
            <button type="button" role="tab" aria-selected={detailsTab === 'worst'} className={'rounded-md px-3 py-2 text-xs font-semibold ' + (detailsTab === 'worst' ? 'bg-rose-900/50 text-rose-200' : 'text-slate-300')} onClick={() => setDetailsTab('worst')}>Piores resultados</button>
            <button type="button" role="tab" aria-selected={detailsTab === 'triggers'} className={'rounded-md px-3 py-2 text-xs font-semibold ' + (detailsTab === 'triggers' ? 'bg-violet-900/50 text-violet-200' : 'text-slate-300')} onClick={() => setDetailsTab('triggers')}>Gatilhos / estratégia</button>
          </div>
        </div>
        {detailsTab === 'triggers' ? (
          <div className="space-y-2">{triggerTrades.length ? triggerTrades.slice(0, 8).map((trade) => <article key={trade.id} className="rounded-lg border border-[#303344] bg-[#11131c] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-white">{trade.asset} · {trade.type === 'Compra' ? 'Long' : 'Short'} · {trade.session === 'night' ? 'Noite' : 'Dia'}</p><span className={'text-sm font-semibold ' + toneClass(trade.pnl)}>{signedMoney(trade.pnl, hidden)}</span></div>
            <p className="mt-1 text-xs text-slate-500">{formatDate(trade.date)} · Estratégia / gatilho registrado</p><p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{trade.notes}</p>
            {!hidden && snapshot.screenshotUrls[trade.id] ? <button type="button" className="mt-2 text-xs font-semibold text-blue-300" onClick={() => setSelectedScreenshot(snapshot.screenshotUrls[trade.id] ?? null)}>Ver print da operação</button> : null}
          </article>) : <EmptyMessage>Nenhuma operação tem estratégia ou gatilho anotado neste filtro.</EmptyMessage>}</div>
        ) : <TradeDetailsTable trades={detailsTab === 'best' ? bestTrades : worstTrades} hidden={hidden} screenshotUrls={snapshot.screenshotUrls} onOpenScreenshot={setSelectedScreenshot} />}
      </section>

      {selectedScreenshot ? <div role="dialog" aria-modal="true" aria-label="Print da operação" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4">
        <div className="w-full max-w-5xl rounded-xl border border-[#34384a] bg-[#181b27] p-3"><div className="mb-2 flex justify-end"><button type="button" className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-[#303344]" onClick={() => setSelectedScreenshot(null)}>Fechar</button></div><img src={selectedScreenshot} alt="Print da operação" className="mx-auto max-h-[80vh] w-auto max-w-full rounded-lg object-contain" /></div>
      </div> : null}
    </div>
  );
}


function TradeDetailsTable({
  trades,
  hidden,
  screenshotUrls,
  onOpenScreenshot,
}: {
  trades: readonly Trade[];
  hidden: boolean;
  screenshotUrls: Record<string, string>;
  onOpenScreenshot: (url: string | null) => void;
}) {
  if (trades.length === 0) return <EmptyMessage>Não há operações decididas neste filtro.</EmptyMessage>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] border-collapse text-left text-sm">
        <thead><tr className="border-b border-[#34384a] text-xs text-slate-400">
          <th className="px-3 py-3">#</th><th className="px-3 py-3">Ativo</th><th className="px-3 py-3">Direção</th><th className="px-3 py-3">Sessão</th><th className="px-3 py-3">Data</th><th className="px-3 py-3 text-right">Resultado</th><th className="px-3 py-3">R/R</th><th className="px-3 py-3">Print</th>
        </tr></thead>
        <tbody>{trades.map((trade, index) => {
          const screenshotUrl = screenshotUrls[trade.id];
          return <tr key={trade.id} className="border-b border-[#2e3142] last:border-0">
            <td className="px-3 py-3 text-slate-500">{index + 1}</td>
            <td className="px-3 py-3 font-semibold text-white">{trade.asset}</td>
            <td className="px-3 py-3 text-slate-300">{trade.type === 'Compra' ? 'Long' : 'Short'}</td>
            <td className="px-3 py-3 text-slate-300">{trade.session === 'night' ? 'Noite' : 'Dia'}</td>
            <td className="px-3 py-3 text-slate-400">{formatDate(trade.date)}</td>
            <td className={'px-3 py-3 text-right font-semibold ' + toneClass(trade.pnl)}>{signedMoney(trade.pnl, hidden)}</td>
            <td className="px-3 py-3 text-slate-300">{trade.riskReward ? formatRR(trade.riskReward) : '—'}</td>
            <td className="px-3 py-3">{!hidden && screenshotUrl ? <button type="button" className="text-blue-300 hover:text-blue-200" onClick={() => onOpenScreenshot(screenshotUrl)}>Ver imagem</button> : '—'}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  );
}

function groupTradesByPeriod(trades: readonly Trade[], period: EquityPeriod): Trade[] {
  const grouped = new Map<string, number>();
  for (const trade of trades) {
    const key = period === 'month' ? trade.date.slice(0, 7) : period === 'week' ? startOfWeek(trade.date) : trade.date;
    grouped.set(key, (grouped.get(key) ?? 0) + trade.pnl);
  }
  const template = trades[0];
  if (!template) return [];
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, pnl], index) => ({
    ...template,
    id: 'equity-' + period + '-' + index,
    date,
    pnl,
    riskReward: undefined,
    breakEvenOutcome: undefined,
    notes: '',
    screenshotPath: '',
  }));
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <section className="h-full rounded-xl border border-[#2e3142] bg-[#181b27] p-4"><div className="mb-4"><h2 className="font-semibold text-white">{title}</h2>{subtitle ? <p className="mt-1 text-xs leading-relaxed text-slate-400">{subtitle}</p> : null}</div><div className="space-y-3">{children}</div></section>;
}
function SummaryTile({ label, value, detail, tone = 'text-white' }: { label: string; value: string; detail: string; tone?: string }) {
  return <div className="rounded-xl border border-[#2e3142] bg-[#181b27] p-4"><p className="text-xs font-medium text-slate-400">{label}</p><p className={'mt-2 truncate text-2xl font-bold ' + tone}>{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div>;
}
function Metric({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
  return <div className="rounded-lg bg-[#11131c] p-3"><p className="text-xs text-slate-400">{label}</p><p className={'mt-1 text-lg font-bold ' + tone}>{value}</p></div>;
}
function CountTile({ label, value, tone = 'default' }: { label: string; value: number; tone?: 'default' | 'success' | 'danger' }) {
  const color = tone === 'success' ? 'text-emerald-300' : tone === 'danger' ? 'text-rose-300' : 'text-blue-300';
  return <div className="rounded-lg bg-[#11131c] p-3"><p className="text-xs text-slate-400">{label}</p><p className={'mt-1 text-xl font-bold ' + color}>{value}</p></div>;
}
function EmptyMessage({ children }: { children: ReactNode }) {
  return <p className="py-4 text-center text-sm text-slate-500">{children}</p>;
}
function toneClass(value: number): string {
  return value > 0 ? 'text-emerald-300' : value < 0 ? 'text-rose-300' : 'text-slate-300';
}
function formatPercent(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
}
function formatFactor(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2).replace('.', ',') : value > 0 ? '∞' : '0,00';
}
function formatRR(value: number): string {
  return '1:' + value.toFixed(2).replace('.', ',');
}
function readGoal(): string {
  try { return window.localStorage.getItem(GOAL_KEY) ?? ''; } catch { return ''; }
}
function readLayout(): DashboardCardConfig[] {
  try {
    const saved = window.localStorage.getItem(LAYOUT_KEY);
    if (!saved) return DEFAULT_LAYOUT.map((item) => ({ ...item }));
    const parsed = JSON.parse(saved) as DashboardCardConfig[];
    if (!Array.isArray(parsed)) return DEFAULT_LAYOUT.map((item) => ({ ...item }));
    const known = new Set(DEFAULT_LAYOUT.map((item) => item.id));
    const orderedIds = [...parsed.map((item) => item.id).filter((id) => known.has(id)), ...DEFAULT_LAYOUT.map((item) => item.id).filter((id) => !parsed.some((savedItem) => savedItem.id === id))];
    return [...new Set(orderedIds)].map((id) => {
      const fallback = DEFAULT_LAYOUT.find((item) => item.id === id)!;
      const stored = parsed.find((item) => item.id === id);
      return stored && (stored.size === 1 || stored.size === 2) && typeof stored.visible === 'boolean'
        ? { id, size: stored.size, visible: stored.visible }
        : { ...fallback };
    });
  } catch { return DEFAULT_LAYOUT.map((item) => ({ ...item })); }
}
function resolveRange(period: Period, todayISO: string, customStart: string, customEnd: string): { start: string; end: string } {
  switch (period) {
    case 'today': return { start: todayISO, end: todayISO };
    case 'week': return { start: startOfWeek(todayISO), end: todayISO };
    case '7d': return { start: shiftDate(todayISO, -6), end: todayISO };
    case '30d': return { start: shiftDate(todayISO, -29), end: todayISO };
    case 'month': return { start: todayISO.slice(0, 7) + '-01', end: todayISO };
    case 'custom': return { start: customStart, end: customEnd };
    default: return { start: '', end: '' };
  }
}
function shiftDate(isoDate: string, days: number): string {
  const date = new Date(isoDate + 'T12:00:00');
  date.setDate(date.getDate() + days);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}
function startOfWeek(isoDate: string): string {
  const date = new Date(isoDate + 'T12:00:00');
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}
