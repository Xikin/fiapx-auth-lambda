import { AsyncLocalStorage } from 'node:async_hooks';
import type { Campos, Logger } from '../../domain/portas/logger';

type Nivel = 'info' | 'warn' | 'error';
const PESO: Record<Nivel, number> = { info: 30, warn: 40, error: 50 };

export type Escrever = (linha: string) => void;

const contextoDaRequisicao = new AsyncLocalStorage<Campos>();

/**
 * Roda `fn` com campos (id da requisição, rota, IP de origem) que entram em todo log
 * emitido dentro dela, inclusive nos casos de uso, que não conhecem a requisição.
 * É o que permite ligar `login_recusado` a um IP e achar senhas testadas em várias contas.
 */
export function comContextoDeLog<T>(campos: Campos, fn: () => T): T {
  return contextoDaRequisicao.run(campos, fn);
}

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
        ...contextoDaRequisicao.getStore(),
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
