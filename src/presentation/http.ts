import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import type { Casos } from '../container';
import { DadosInvalidosError, ErroDeAutenticacao, LoginBloqueadoError } from '../domain/erros';
import type { Logger } from '../domain/portas/logger';
import { mensagemDe } from '../infrastructure/observabilidade/logger';

/** Cadastro e login cabem com folga em 8 KB; mais que isso é abuso. */
export const TAMANHO_MAXIMO_CORPO = 8 * 1024;

type Resposta = APIGatewayProxyStructuredResultV2;
export type Rota = (corpo: unknown) => Promise<{ status: number; corpo: unknown }>;
export type Roteador = (
  evento: APIGatewayProxyEventV2,
  contexto: Pick<Context, 'awsRequestId'>,
) => Promise<Resposta>;

class CorpoInvalidoError extends ErroDeAutenticacao {
  readonly status: number;
  readonly codigo: string;
  constructor(status: 400 | 413, codigo: string, mensagem: string) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

function resposta(
  status: number,
  corpo: unknown,
  idRequisicao: string,
  cabecalhos: Record<string, string> = {},
): Resposta {
  return {
    statusCode: status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Token e dados da conta não podem ficar em cache de navegador ou proxy.
      'cache-control': 'no-store',
      'x-request-id': idRequisicao,
      ...cabecalhos,
    },
    body: JSON.stringify(corpo),
  };
}

function lerCorpo(evento: APIGatewayProxyEventV2): unknown {
  const bruto = evento.body ?? '';
  const texto = evento.isBase64Encoded ? Buffer.from(bruto, 'base64').toString('utf8') : bruto;
  if (Buffer.byteLength(texto, 'utf8') > TAMANHO_MAXIMO_CORPO)
    throw new CorpoInvalidoError(413, 'PAYLOAD_TOO_LARGE', 'Corpo da requisição grande demais');
  if (texto.trim() === '') return {};
  try {
    return JSON.parse(texto);
  } catch {
    throw new CorpoInvalidoError(400, 'INVALID_BODY', 'O corpo da requisição precisa ser JSON');
  }
}

/**
 * Roteia o evento do API Gateway (payload 2.0) para o caso de uso. O mesmo
 * roteador atende o servidor local, que monta um evento equivalente.
 */
export function criarRoteador(casos: Casos, logger: Logger): Roteador {
  const rotas: Record<string, Rota> = {
    'POST /auth/cadastro': async (corpo) => ({
      status: 201,
      corpo: { usuario: await casos.cadastrar.execute(corpo) },
    }),
    'POST /auth/login': async (corpo) => ({
      status: 200,
      corpo: await casos.autenticar.execute(corpo),
    }),
  };

  return async (evento, contexto) => {
    const metodo = evento.requestContext.http.method.toUpperCase();
    const caminho = evento.rawPath.replace(/\/+$/, '') || '/';
    const idRequisicao =
      evento.headers?.['x-request-id'] ?? evento.requestContext.requestId ?? contexto.awsRequestId;
    const log = logger.filho({ idRequisicao, rota: `${metodo} ${caminho}` });

    const rota = rotas[`${metodo} ${caminho}`];
    if (!rota)
      return resposta(
        404,
        { statusCode: 404, code: 'NOT_FOUND', message: 'Rota não encontrada' },
        idRequisicao,
      );

    try {
      const { status, corpo } = await rota(lerCorpo(evento));
      return resposta(status, corpo, idRequisicao);
    } catch (erro) {
      if (erro instanceof ErroDeAutenticacao) {
        const corpo = {
          statusCode: erro.status,
          code: erro.codigo,
          message: erro.message,
          ...(erro instanceof DadosInvalidosError ? { errors: erro.campos } : {}),
        };
        const cabecalhos: Record<string, string> =
          erro instanceof LoginBloqueadoError
            ? { 'retry-after': String(erro.segundosRestantes) }
            : {};
        return resposta(erro.status, corpo, idRequisicao, cabecalhos);
      }
      log.error({ evento: 'erro_interno', erro: mensagemDe(erro) }, 'erro não tratado');
      return resposta(
        500,
        { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Erro interno do servidor' },
        idRequisicao,
      );
    }
  };
}
