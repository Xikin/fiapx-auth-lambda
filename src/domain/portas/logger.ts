export type Campos = Record<string, unknown>;

export interface Logger {
  info(campos: Campos, mensagem: string): void;
  warn(campos: Campos, mensagem: string): void;
  error(campos: Campos, mensagem: string): void;
  filho(campos: Campos): Logger;
}
