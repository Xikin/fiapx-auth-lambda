import type {
  APIGatewayRequestAuthorizerEventV2,
  APIGatewaySimpleAuthorizerWithContextResult,
} from 'aws-lambda';
import type { Logger } from '../domain/portas/logger';
import { mensagemDe } from '../infrastructure/observabilidade/logger';
import type { UsuarioDoToken } from '../infrastructure/seguranca/tokens';

export interface ContextoAutorizado {
  sub: string;
  email: string;
}
export type RespostaDoAutorizador = APIGatewaySimpleAuthorizerWithContextResult<ContextoAutorizado>;

export interface Verificador {
  verificar(token: string): Promise<UsuarioDoToken>;
}

/** Caracteres de um JWT compacto (base64url e pontos); qualquer outra coisa é recusada. */
const CABECALHO_BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

const NEGADO: RespostaDoAutorizador = {
  isAuthorized: false,
  context: { sub: '', email: '' },
};

/**
 * Autorizador Lambda do API Gateway (resposta simples, payload 2.0). Barra na borda
 * o token que a Video API recusaria, para a requisição inválida nem chegar ao cluster.
 * A API confere de novo: este é o primeiro filtro, não o único (ADR 0005).
 */
export function criarAutorizador(verificador: Verificador, logger: Logger) {
  return async (evento: APIGatewayRequestAuthorizerEventV2): Promise<RespostaDoAutorizador> => {
    const cabecalho = evento.headers?.['authorization'] ?? '';
    const encontrado = CABECALHO_BEARER.exec(cabecalho);
    if (!encontrado?.[1]) {
      logger.info({ evento: 'token_recusado', motivo: 'cabecalho_ausente_ou_invalido' }, 'negado');
      return NEGADO;
    }
    try {
      const usuario = await verificador.verificar(encontrado[1]);
      return { isAuthorized: true, context: { sub: usuario.id, email: usuario.email } };
    } catch (erro) {
      logger.info({ evento: 'token_recusado', motivo: mensagemDe(erro) }, 'negado');
      return NEGADO;
    }
  };
}
