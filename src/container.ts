import { randomUUID } from 'node:crypto';
import { AutenticarUsuarioUseCase } from './application/autenticar-usuario.use-case';
import { CadastrarUsuarioUseCase } from './application/cadastrar-usuario.use-case';
import type { Env, EnvDoAutorizador } from './config/env';
import type { Logger } from './domain/portas/logger';
import type { Relogio } from './domain/portas/seguranca';
import { criarClienteDynamoDB } from './infrastructure/dynamodb/cliente';
import { RepositorioDeUsuariosDynamoDB } from './infrastructure/dynamodb/repositorio-dynamodb';
import { HashBcrypt } from './infrastructure/seguranca/hash-bcrypt';
import { EmissorDeTokenJose, VerificadorDeTokenJose } from './infrastructure/seguranca/tokens';

const relogio: Relogio = { agora: () => new Date() };

export interface Casos {
  cadastrar: CadastrarUsuarioUseCase;
  autenticar: AutenticarUsuarioUseCase;
}

/** Monta os casos de uso da função de cadastro e login. */
export function montarCasos(env: Env, logger: Logger) {
  const dynamo = criarClienteDynamoDB({ regiao: env.AWS_REGION, endpoint: env.DYNAMODB_ENDPOINT });
  const usuarios = new RepositorioDeUsuariosDynamoDB(dynamo, env.TABELA_USUARIOS);
  const hash = new HashBcrypt(env.BCRYPT_CUSTO);
  const tokens = new EmissorDeTokenJose(
    {
      segredo: env.JWT_SECRET,
      emissor: env.JWT_ISSUER,
      audiencia: env.JWT_AUDIENCE,
      validadeSegundos: env.JWT_VALIDADE_SEGUNDOS,
    },
    relogio,
  );
  const casos: Casos = {
    cadastrar: new CadastrarUsuarioUseCase({ usuarios, hash, relogio, ids: { novo: randomUUID } }),
    autenticar: new AutenticarUsuarioUseCase(
      { usuarios, hash, tokens, relogio, logger },
      { maximoDeFalhas: env.LOGIN_MAXIMO_FALHAS, bloqueioSegundos: env.LOGIN_BLOQUEIO_SEGUNDOS },
    ),
  };
  return { casos, dynamo, hash };
}

export function montarVerificador(env: EnvDoAutorizador) {
  return new VerificadorDeTokenJose(
    { segredo: env.JWT_SECRET, emissor: env.JWT_ISSUER, audiencia: env.JWT_AUDIENCE },
    relogio,
  );
}
