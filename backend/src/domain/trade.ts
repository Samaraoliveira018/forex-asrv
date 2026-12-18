import { DomainError } from './errors';

export const BREAK_EVEN_TOLERANCE = 2;

export type TradeType = 'Compra' | 'Venda';

/** Sessão do mercado: abertura da manhã (`day`) ou da noite (`night`). */
export type TradeSession = 'day' | 'night';

/** Desfecho do preço após mover o stop para o breakeven. */
export type BreakEvenOutcome = 'sl' | 'tp';

const BREAK_EVEN_NOTE_MARKER = /\n?\[\[ASRV_BE_OUTCOME:(sl|tp)\]\]\s*$/;

/** Mantém o desfecho no campo notes existente para sincronizar sem alterar o schema remoto. */
export function decodeBreakEvenOutcomeFromNotes(value: string | null | undefined): { notes: string; breakEvenOutcome?: BreakEvenOutcome } {
  const notes = value ?? '';
  const match = BREAK_EVEN_NOTE_MARKER.exec(notes);
  if (!match) return { notes };
  return { notes: notes.slice(0, match.index).trimEnd(), breakEvenOutcome: match[1] as BreakEvenOutcome };
}

export function encodeBreakEvenOutcomeInNotes(value: string | null | undefined, outcome?: BreakEvenOutcome): string {
  const cleanNotes = decodeBreakEvenOutcomeFromNotes(value).notes.trimEnd();
  return outcome ? cleanNotes + (cleanNotes ? '\n' : '') + '[[ASRV_BE_OUTCOME:' + outcome + ']]' : cleanNotes;
}

export interface Trade {
  id: string;
  date: string;
  asset: string;
  type: TradeType;
  /** Sessão em que a operação foi feita. */
  session: TradeSession;
  lots: number;
  pnl: number;
  riskReward?: number;
  breakEvenOutcome?: BreakEvenOutcome;
  notes: string;
  /** Caminho do print no bucket do Supabase Storage ('' quando não há print). */
  screenshotPath: string;
}

export interface TradeInput {
  id?: string;
  date: string;
  asset: string;
  type: TradeType;
  /** Ausente em registros antigos: assume `day`. */
  session?: TradeSession;
  lots: number;
  pnl: number;
  riskReward?: number;
  breakEvenOutcome?: BreakEvenOutcome;
  notes?: string;
  screenshotPath?: string;
}

export interface CreateTradeOptions {
  generateId?: () => string;
}

export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isBreakEven(pnl: number): boolean {
  return Number.isFinite(pnl) && Math.abs(pnl) < BREAK_EVEN_TOLERANCE;
}

/** Stop = perda real (fora da tolerância de break even). */
export function isStop(pnl: number): boolean {
  return Number.isFinite(pnl) && pnl < 0 && !isBreakEven(pnl);
}

/** Nome curto da sessão para exibição. */
export function sessionLabel(session: TradeSession): string {
  return session === 'night' ? 'Noite' : 'Dia';
}

export function createTrade(input: TradeInput, options: CreateTradeOptions = {}): Trade {
  if (!isIsoDate(input.date)) {
    throw new DomainError('INVALID_DATE', 'Data da operação inválida.');
  }

  const asset = input.asset.trim().toUpperCase();
  if (!asset) {
    throw new DomainError('INVALID_ASSET', 'Informe o ativo da operação.');
  }

  if (input.type !== 'Compra' && input.type !== 'Venda') {
    throw new DomainError('INVALID_TYPE', 'Tipo da operação inválido.');
  }

  const session = normalizeSession(input.session);

  if (!Number.isFinite(input.lots) || input.lots <= 0) {
    throw new DomainError('INVALID_LOTS', 'A quantidade de lotes deve ser maior que zero.');
  }

  if (!Number.isFinite(input.pnl)) {
    throw new DomainError('INVALID_PNL', 'O resultado da operação deve ser um número.');
  }

  if (input.riskReward !== undefined && (!Number.isFinite(input.riskReward) || input.riskReward <= 0)) {
    throw new DomainError('INVALID_RISK_REWARD', 'Informe um risco/retorno maior que zero, por exemplo 3 para 1:3.');
  }

  if (input.breakEvenOutcome !== undefined && input.breakEvenOutcome !== 'sl' && input.breakEvenOutcome !== 'tp') {
    throw new DomainError('INVALID_BE_OUTCOME', 'Desfecho do breakeven inválido.');
  }

  const breakEvenOutcome = isBreakEven(input.pnl) ? input.breakEvenOutcome : undefined;
  const id = input.id?.trim() || options.generateId?.() || defaultId();

  return {
    id,
    date: input.date,
    asset,
    type: input.type,
    session,
    lots: input.lots,
    pnl: input.pnl,
    riskReward: input.riskReward,
    ...(breakEvenOutcome ? { breakEvenOutcome } : {}),
    notes: input.notes?.trim() ?? '',
    screenshotPath: normalizeScreenshotPath(input.screenshotPath),
  };
}

/** Registros antigos (sem sessão) contam como sessão do dia. */
function normalizeSession(value: TradeSession | string | undefined): TradeSession {
  if (!value) return 'day';
  if (value !== 'day' && value !== 'night') {
    throw new DomainError('INVALID_SESSION', 'Sessão da operação inválida.');
  }
  return value;
}

function normalizeScreenshotPath(value: string | undefined): string {
  const path = value?.trim() ?? '';
  if (!path || path.includes('..')) return '';
  return path.replace(/^\/+/, '');
}

function defaultId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function parseRiskReward(value: string): number | undefined {
  const input = value.trim().replace(/^1\s*:\s*/, '').replace(',', '.');
  if (!value.trim()) return undefined;
  return /^\d+(?:\.\d+)?$/.test(input) ? Number(input) : NaN;
}

export function formatRiskReward(value: number): string {
  return '1:' + String(value).replace('.', ',');
}
