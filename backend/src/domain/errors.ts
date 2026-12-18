export type DomainErrorCode =
  | 'INVALID_DATE'
  | 'INVALID_ASSET'
  | 'INVALID_LOTS'
  | 'INVALID_PNL'
  | 'INVALID_RISK_REWARD'
  | 'INVALID_BE_OUTCOME'
  | 'INVALID_TYPE'
  | 'INVALID_SESSION'
  | 'INVALID_BALANCE'
  | 'INVALID_CREDENTIALS'
  | 'NO_TRADE_WITH_TRADES'
  | 'TRADE_RULE'
  | 'INVALID_DAILY_PLAN'
  | 'AUTH_REQUIRED';

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'DomainError';
    this.code = code;
  }
}
