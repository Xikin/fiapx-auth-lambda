import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  APIGatewayRequestAuthorizerEventV2,
  Context,
} from 'aws-lambda';
import { carregarEnv, carregarEnvDoAutorizador } from './config/env';
import { montarCasos, montarVerificador } from './container';
import { criarLogger, mensagemDe } from './infrastructure/observabilidade/logger';
import { criarAutorizador, type RespostaDoAutorizador } from './presentation/autorizador';
import { criarRoteador, type Roteador } from './presentation/http';

/**
 * Pontos de entrada da Lambda. O mesmo pacote serve as duas funções do Terraform:
 * `index.handler` (cadastro e login) e `index.autorizar` (autorizador do gateway).
 * Cada uma monta só o que usa, uma vez por instância (fora do caminho quente).
 */

let roteador: Roteador | undefined;
let autorizador:
  ((e: APIGatewayRequestAuthorizerEventV2) => Promise<RespostaDoAutorizador>) | undefined;

function montarRoteador(): Roteador {
  const env = carregarEnv();
  const logger = criarLogger(env.LOG_LEVEL);
  const { casos, hash } = montarCasos(env, logger);
  // Prepara o hash fictício já no cold start (ver `HashBcrypt.hashFicticio`).
  hash
    .hashFicticio()
    .catch((erro: unknown) =>
      logger.warn({ evento: 'hash_ficticio_falhou', erro: mensagemDe(erro) }, 'hash fictício'),
    );
  return criarRoteador(casos, logger);
}

export async function handler(
  evento: APIGatewayProxyEventV2,
  contexto: Context,
): Promise<APIGatewayProxyStructuredResultV2> {
  roteador ??= montarRoteador();
  return roteador(evento, contexto);
}

export async function autorizar(
  evento: APIGatewayRequestAuthorizerEventV2,
): Promise<RespostaDoAutorizador> {
  if (!autorizador) {
    const env = carregarEnvDoAutorizador();
    autorizador = criarAutorizador(montarVerificador(env), criarLogger(env.LOG_LEVEL));
  }
  return autorizador(evento);
}

/** Só para os testes: força a próxima chamada a ler o ambiente de novo. */
export function reiniciarParaTestes(): void {
  roteador = undefined;
  autorizador = undefined;
}
