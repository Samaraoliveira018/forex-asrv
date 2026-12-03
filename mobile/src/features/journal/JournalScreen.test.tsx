import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { createTrade } from '@asrv/backend';
import { BffProvider } from '../../BffContext';
import { createFakeBff, emptySnapshot, localToday } from '../../test/fakeBff';
import { JournalScreen } from './JournalScreen';

const trade = createTrade({
  id: 't1',
  date: '2026-10-21',
  asset: 'EURUSD',
  type: 'Compra',
  lots: 1,
  pnl: 100,
  notes: '',
});

async function renderJournal(options: {
  trades?: ReturnType<typeof createTrade>[];
  noTradeDays?: string[];
  initialBalance?: number;
} = {}) {
  const fake = createFakeBff({
    snapshot: emptySnapshot(
      options.trades ?? [trade],
      options.noTradeDays ?? [],
      options.initialBalance ?? 1000,
    ),
  });
  const onSignedOut = jest.fn();

  await render(
    <BffProvider bff={fake.bff}>
      <JournalScreen onSignedOut={onSignedOut} />
    </BffProvider>,
  );

  return { fake, onSignedOut };
}

async function openNewTradeModal() {
  await fireEvent.press(screen.getByRole('button', { name: 'Nova operação' }));
  expect(await screen.findByText('Registrar Nova Operação')).toBeTruthy();
}

describe('JournalScreen (mobile)', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const destructive = buttons?.find((button) => button.style === 'destructive');
      destructive?.onPress?.();
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('seleciona um dia no calendário e filtra ganhos, perdas e break even', async () => {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const otherDay = `${day.slice(0, 8)}02`;
    const entries = [
      createTrade({ ...trade, id: 'gain', date: day, asset: 'EURUSD', pnl: 20 }),
      createTrade({ ...trade, id: 'loss', date: day, asset: 'GBPUSD', pnl: -7 }),
      createTrade({ ...trade, id: 'be', date: day, asset: 'USDJPY', pnl: -1.99 }),
      createTrade({ ...trade, id: 'other', date: otherDay, asset: 'XAUUSD', pnl: 50 }),
    ];
    await renderJournal({ trades: entries });
    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir calendário' }));
    const formatted = `01/${day.slice(5, 7)}/${day.slice(2, 4)}`;
    await fireEvent.press(screen.getByRole('button', { name: `${formatted}, com registros` }));
    expect(screen.queryByText('XAUUSD')).toBeNull();
    expect(screen.getByText('EURUSD')).toBeTruthy();
    expect(screen.getByText('+ US$ 11,01')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Perdas' }));
    expect(screen.getByText('GBPUSD')).toBeTruthy();
    expect(screen.queryByText('EURUSD')).toBeNull();
    expect(screen.queryByText('USDJPY')).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'BE' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Lista' }));
    expect(screen.getByText('BREAK EVEN')).toBeTruthy();
    expect(screen.getByText('USDJPY')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Todos' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Todos os dias' }));
    expect(screen.getByText('XAUUSD')).toBeTruthy();
  }, 20000);

  it('mostra o saldo e mantém histórico e plano em abas próprias', async () => {
    await renderJournal();
    expect(await screen.findByText('Saldo atual')).toBeTruthy();
    expect(screen.getByText(/Operações hoje: 0/)).toBeTruthy();
    expect(screen.queryByText('Abrir calendário')).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    expect(screen.getByText('EURUSD')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abrir calendário' })).toBeTruthy();
  });

  it('mostra ganhos e perdas em percentual sobre o capital de abertura do dia', async () => {
    const currentDay = localToday();
    const previous = new Date(`${currentDay}T00:00:00`);
    previous.setDate(previous.getDate() - 1);
    const previousDay = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}-${String(previous.getDate()).padStart(2, '0')}`;
    const entries = [
      createTrade({ ...trade, id: 'previous', date: previousDay, pnl: 18 }),
      createTrade({ ...trade, id: 'loss', date: currentDay, pnl: -5 }),
      createTrade({ ...trade, id: 'gain', date: currentDay, pnl: 12 }),
    ];
    await renderJournal({ trades: entries, initialBalance: 1000 });
    expect(await screen.findByText('0.49%')).toBeTruthy();
    expect(screen.getByText('1.18%')).toBeTruthy();
  });

  it('registra uma nova operação pelo modal e atualiza a lista', async () => {
    const { fake } = await renderJournal();

    await openNewTradeModal();
    await fireEvent.changeText(screen.getByLabelText('Ativo'), 'gbpusd');
    await fireEvent.press(screen.getByRole('tab', { name: 'Noite' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Venda (Short)' }));
    await fireEvent.changeText(screen.getByLabelText('Lotes / Contratos'), '0.5');
    await fireEvent.changeText(screen.getByLabelText('Resultado'), '-25');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar Operação' }));

    await waitFor(() => {
      expect(fake.mocks.saveTrade).toHaveBeenCalledWith(
        expect.objectContaining({
          date: localToday(),
          asset: 'gbpusd',
          type: 'Venda',
          session: 'night',
          lots: 0.5,
          pnl: -25,
        }),
        undefined,
      );
    });
    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    expect(await screen.findByText('GBPUSD')).toBeTruthy();
  });

  it('anexa um print à operação', async () => {
    const { fake } = await renderJournal();

    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'file://print.jpg',
          width: 800,
          height: 600,
          base64: 'AAECAwQ=',
          mimeType: 'image/jpeg',
        },
      ],
    });

    await openNewTradeModal();
    await fireEvent.changeText(screen.getByLabelText('Ativo'), 'EURUSD');
    await fireEvent.changeText(screen.getByLabelText('Resultado'), '10');
    await fireEvent.press(screen.getByTestId('attach-screenshot'));

    await waitFor(() => expect(screen.getByText('Trocar print')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar Operação' }));

    await waitFor(() => {
      expect(fake.mocks.saveTrade).toHaveBeenCalledWith(
        expect.objectContaining({ asset: 'EURUSD' }),
        'data:image/webp;base64,AAECAwQ=',
      );
    });
  });

  it('edita uma operação existente mantendo o id', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await screen.findByText('EURUSD');
    await fireEvent.press(screen.getByLabelText('Editar EURUSD de 21/10/26'));
    expect(await screen.findByText('Editar Operação')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Resultado'), '150');
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar Operação' }));

    await waitFor(() => {
      expect(fake.mocks.saveTrade).toHaveBeenCalledWith(
        expect.objectContaining({ id: 't1', pnl: 150 }),
        undefined,
      );
    });
    await fireEvent.press(screen.getByRole('tab', { name: 'Diário' }));
    expect((await screen.findAllByText('US$ 1.150,00')).length).toBeGreaterThan(0);
  });

  it('mostra os avisos de disciplina devolvidos pelo BFF', async () => {
    const { fake } = await renderJournal();
    fake.mocks.saveTrade.mockResolvedValueOnce({
      trade,
      synced: true,
      warnings: ['Duas perdas consecutivas. Encerre as operações do dia.'],
    });

    await openNewTradeModal();
    await fireEvent.changeText(screen.getByLabelText('Ativo'), 'EURUSD');
    await fireEvent.changeText(screen.getByLabelText('Resultado'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar Operação' }));

    expect(await screen.findByText('Duas perdas consecutivas. Encerre as operações do dia.')).toBeTruthy();
  });

  it('exclui uma operação pelo histórico após confirmação', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await screen.findByText('EURUSD');
    await fireEvent.press(screen.getByLabelText('Excluir EURUSD de 21/10/26'));

    await waitFor(() => expect(fake.mocks.deleteTrade).toHaveBeenCalledWith('t1'));
    await waitFor(() => expect(screen.queryByText('EURUSD')).toBeNull());
  });

  it('registra e remove um dia sem operação', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await screen.findByText('EURUSD');
    await fireEvent.press(screen.getByRole('button', { name: 'Dia sem operar' }));
    expect(await screen.findByText('Registrar Dia Sem Operar')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Data sem operação'), '20/10/26');
    await fireEvent.press(screen.getByRole('button', { name: 'Registrar' }));

    await waitFor(() =>
      expect(fake.mocks.registerNoTradeDay).toHaveBeenCalledWith('2026-10-20'),
    );
    expect(await screen.findByText(/Preservação de Capital/)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Excluir dia sem operar 20/10/26'));
    await waitFor(() =>
      expect(fake.mocks.removeNoTradeDay).toHaveBeenCalledWith('2026-10-20'),
    );
  });

  it('edita o saldo inicial pelo topo', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByLabelText('Mais ações'));
    await fireEvent.press(await screen.findByLabelText('Editar saldo inicial'));
    expect((await screen.findAllByText('Saldo Inicial')).length).toBeGreaterThan(0);
    await fireEvent.changeText(screen.getByLabelText('Saldo Inicial'), '1500');
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar Saldo' }));

    await waitFor(() =>
      expect(fake.mocks.saveInitialBalance).toHaveBeenCalledWith(1500),
    );
    expect(await screen.findByText('US$ 1.600,00')).toBeTruthy();
  });

  it('alterna entre grid e lista e oculta os valores', async () => {
    await renderJournal();

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await screen.findByText('EURUSD');
    expect(screen.getByText(/Lotes \/ Contratos/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Lista' }));
    await waitFor(() => expect(screen.queryByText(/Lotes \/ Contratos/)).toBeNull());
    expect(screen.getByText('1 lote(s)', { exact: false })).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Ocultar valores'));
    expect(screen.getAllByText('••••••').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Mostrar valores')).toBeTruthy();
  });

  it('ordena a lista do histórico do mais recente para o mais antigo', async () => {
    const older = createTrade({
      id: 'older',
      date: '2026-10-20',
      asset: 'EURUSD',
      type: 'Compra',
      lots: 1,
      pnl: 10,
    });
    const recentFirst = createTrade({
      id: 'recent-first',
      date: '2026-10-22',
      asset: 'GBPUSD',
      type: 'Compra',
      lots: 1,
      pnl: 20,
    });
    const recentLast = createTrade({
      id: 'recent-last',
      date: '2026-10-22',
      asset: 'USDCAD',
      type: 'Venda',
      lots: 1,
      pnl: -5,
    });
    await renderJournal({ trades: [older, recentFirst, recentLast] });

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await fireEvent.press(await screen.findByRole('tab', { name: 'Lista' }));
    await waitFor(() => expect(screen.queryByText(/Lotes \/ Contratos/)).toBeNull());

    const assets = screen
      .getAllByText(/^(EURUSD|GBPUSD|USDCAD)$/)
      .map((node) => node.props.children);
    expect(assets).toEqual(['USDCAD', 'GBPUSD', 'EURUSD']);
  });

  it('navega entre Dashboard, Diário, Plano e Estatísticas', async () => {
    await renderJournal();

    await fireEvent.press(screen.getByLabelText('Mais ações'));
    await fireEvent.press(screen.getByRole('button', { name: 'Visão geral' }));
    expect(await screen.findByText('Dashboard Geral')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Plano' }));
    expect(await screen.findByText('Checklist Operacional Diário')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Mais ações'));
    await fireEvent.press(screen.getByRole('button', { name: 'Estatísticas' }));
    expect(await screen.findByText('Dados Estatísticos Detalhados')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Diário' }));
    expect(await screen.findByText('Saldo atual')).toBeTruthy();
  });

  it('importa um backup JSON pelo menu de ações', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByLabelText('Mais ações'));
    expect(await screen.findByText('Armazenamento e Dados')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Importar JSON' }));
    expect(await screen.findByText('Importar JSON')).toBeTruthy();

    const payload = JSON.stringify({
      trades: [
        {
          id: 't2',
          date: '2026-10-19',
          asset: 'GBPUSD',
          type: 'Venda',
          lots: 0.5,
          pnl: -20,
          notes: 'Importada',
        },
      ],
      noTradeDays: ['2026-10-18'],
      initialBalance: 1200,
    });

    await fireEvent.changeText(screen.getByLabelText('Conteúdo JSON'), payload);
    await fireEvent.press(screen.getByRole('button', { name: 'Importar Dados' }));

    await waitFor(() => {
      expect(fake.mocks.saveTrade).toHaveBeenCalledWith(
        expect.objectContaining({ asset: 'GBPUSD' }),
      );
    });
    await waitFor(() =>
      expect(fake.mocks.registerNoTradeDay).toHaveBeenCalledWith('2026-10-18'),
    );
    expect(fake.mocks.saveInitialBalance).toHaveBeenCalledWith(1200);
    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    expect(await screen.findByText('GBPUSD')).toBeTruthy();
  });

  it('reseta o histórico pelo menu de ações', async () => {
    const { fake } = await renderJournal();

    await fireEvent.press(screen.getByRole('tab', { name: 'Histórico' }));
    await screen.findByText('EURUSD');
    await fireEvent.press(screen.getByLabelText('Mais ações'));
    await fireEvent.press(screen.getByRole('button', { name: 'Resetar Todos os Dados' }));

    await waitFor(() => expect(fake.mocks.resetJournal).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('EURUSD')).toBeNull());
  });

  it('sincroniza pendências pelo topo', async () => {
    const fake = createFakeBff();
    fake.mocks.pendingCount.mockResolvedValue(2);
    const onSignedOut = jest.fn();

    await render(
      <BffProvider bff={fake.bff}>
        <JournalScreen onSignedOut={onSignedOut} />
      </BffProvider>,
    );

    await fireEvent.press(screen.getByLabelText('Mais ações'));
    expect(await screen.findByText('2 pendência(s)')).toBeTruthy();
    fake.mocks.pendingCount.mockResolvedValue(0);
    await fireEvent.press(screen.getByLabelText('Sincronizar dados'));

    await waitFor(() => expect(fake.mocks.flush).toHaveBeenCalled());
    expect(await screen.findByText('Em dia')).toBeTruthy();
  });

  it('sai da conta', async () => {
    const { fake, onSignedOut } = await renderJournal();

    await fireEvent.press(await screen.findByLabelText('Mais ações'));
    await fireEvent.press(screen.getByRole('button', { name: 'Sair da conta' }));

    await waitFor(() => expect(fake.mocks.signOut).toHaveBeenCalled());
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});
