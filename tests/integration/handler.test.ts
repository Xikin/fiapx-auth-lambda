import type { StartedLocalStackContainer } from '@testcontainers/localstack';
import type { Context } from 'aws-lambda';
import { autorizar, handler, reiniciarParaTestes } from '../../src/handler';
import {
  criarClienteDynamoDB,
  criarTabelaDeUsuarios,
} from '../../src/infrastructure/dynamodb/cliente';
import { iniciarDynamoDB } from '../support/containers';
import { eventoDoAutorizador, eventoHttp } from '../support/eventos';

let container: StartedLocalStackContainer;
const contexto = { awsRequestId: 'aws-1' } as Context;
const original = { ...process.env };

beforeAll(async () => {
  const iniciado = await iniciarDynamoDB();
  container = iniciado.container;
  const dynamo = criarClienteDynamoDB({ regiao: 'us-east-1', endpoint: iniciado.endpoint });
  await criarTabelaDeUsuarios(dynamo, 'usuarios-handler');
  dynamo.destroy();
  Object.assign(process.env, {
    TABELA_USUARIOS: 'usuarios-handler',
    DYNAMODB_ENDPOINT: iniciado.endpoint,
    JWT_SECRET: 'h'.repeat(48),
    // Custo mínimo aceito: o fluxo é o mesmo da produção, só mais rápido.
    BCRYPT_CUSTO: '10',
    LOGIN_MAXIMO_FALHAS: '3',
    LOG_LEVEL: 'error',
  });
  reiniciarParaTestes();
});

afterAll(async () => {
  process.env = original;
  reiniciarParaTestes();
  await container?.stop();
});

describe('Lambda de ponta a ponta com DynamoDB', () => {
  it('cadastro, login e o token aceito pelo autorizador', async () => {
    const cadastro = await handler(
      eventoHttp('POST', '/auth/cadastro', {
        nome: 'Bia',
        email: 'Bia@Fiapx.dev',
        senha: 'senha-forte-1',
      }),
      contexto,
    );
    expect(cadastro.statusCode).toBe(201);
    const { usuario } = JSON.parse(cadastro.body!);

    const login = await handler(
      eventoHttp('POST', '/auth/login', { email: 'bia@fiapx.dev', senha: 'senha-forte-1' }),
      contexto,
    );
    expect(login.statusCode).toBe(200);
    const { token } = JSON.parse(login.body!);

    await expect(autorizar(eventoDoAutorizador(`Bearer ${token}`))).resolves.toEqual({
      isAuthorized: true,
      context: { sub: usuario.id, email: 'bia@fiapx.dev' },
    });
  });

  it('bloqueia o login depois das senhas erradas', async () => {
    await handler(
      eventoHttp('POST', '/auth/cadastro', {
        nome: 'Caio',
        email: 'caio@fiapx.dev',
        senha: 'certa-123',
      }),
      contexto,
    );
    const tentar = (senha: string) =>
      handler(eventoHttp('POST', '/auth/login', { email: 'caio@fiapx.dev', senha }), contexto);
    expect((await tentar('errada')).statusCode).toBe(401);
    expect((await tentar('errada')).statusCode).toBe(401);
    expect((await tentar('errada')).statusCode).toBe(401);
    const bloqueado = await tentar('certa-123');
    expect(bloqueado.statusCode).toBe(429);
    expect(Number(bloqueado.headers?.['retry-after'])).toBeGreaterThan(800);
  });
});
