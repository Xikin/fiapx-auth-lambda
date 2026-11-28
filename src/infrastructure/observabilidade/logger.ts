import type { Campos, Logger } from '../../domain/portas/logger';

type Nivel = 'info' | 'warn' | 'error';
const PESO: Record<Nivel, number> = { info: 30, warn: 40, error: 50 };

export type Escrever = (linha: string) => void;

/**
 * Uma linha JSON por evento, como o pino da API e do worker: o CloudWatch (e o
 * New Relic) indexam os campos. Nada de senha, hash ou token passa por aqui.
 */
export function criarLogger(
  nivelMinimo: Nivel = 'info',
  base: Campos = {},
  escrever: Escrever = (linha) => process.stdout.write(`${linha}\n`),
): Logger {
  const emitir = (nivel: Nivel, campos: Campos, mensagem: string) => {
    if (PESO[nivel] < PESO[nivelMinimo]) return;
    escrever(
      JSON.stringify({
        level: nivel,
        time: new Date().toISOString(),
        service: 'fiapx-auth-lambda',
        ...base,
        ...campos,
        msg: mensagem,
      }),
    );
  };
  return {
    info: (campos, mensagem) => emitir('info', campos, mensagem),
    warn: (campos, mensagem) => emitir('warn', campos, mensagem),
    error: (campos, mensagem) => emitir('error', campos, mensagem),
    filho: (campos) => criarLogger(nivelMinimo, { ...base, ...campos }, escrever),
  };
}

export function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}
