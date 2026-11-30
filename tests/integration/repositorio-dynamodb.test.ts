import type { StartedLocalStackContainer } from '@testcontainers/localstack';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { EmailJaCadastradoError } from '../../src/domain/erros';
import type { Usuario } from '../../src/domain/usuario';
import {
  criarClienteDynamoDB,
  criarTabelaDeUsuarios,
} from '../../src/infrastructure/dynamodb/cliente';
import { RepositorioDeUsuariosDynamoDB } from '../../src/infrastructure/dynamodb/repositorio-dynamodb';
import { iniciarDynamoDB } from '../support/containers';

let container: StartedLocalStackContainer;
let dynamo: DynamoDBDocumentClient;
let repo: RepositorioDeUsuariosDynamoDB;
let sequencia = 0;

function usuario(): Usuario {
  sequencia += 1;
  return {
    id: `id-${sequencia}`,
    email: `pessoa${sequencia}@fiapx.dev`,
    nome: 'Pessoa',
    senhaHash: '$2b$04$abc',
    criadoEm: new Date().toISOString(),
    falhasDeLogin: 0,
  };
}

beforeAll(async () => {
  const iniciado = await iniciarDynamoDB();
  container = iniciado.container;
  dynamo = criarClienteDynamoDB({ regiao: 'us-east-1', endpoint: iniciado.endpoint });
  await criarTabelaDeUsuarios(dynamo, 'usuarios-teste');
  // Idempotente: rodar de novo não falha.
  await criarTabelaDeUsuarios(dynamo, 'usuarios-teste');
  repo = new RepositorioDeUsuariosDynamoDB(dynamo, 'usuarios-teste');
});

afterAll(async () => {
  dynamo?.destroy();
  await container?.stop();
});

describe('RepositorioDeUsuariosDynamoDB', () => {
  it('grava e lê de volta o usuário', async () => {
    const u = usuario();
    await repo.criar(u);
    await expect(repo.buscarPorEmail(u.email)).resolves.toEqual(u);
    await expect(repo.buscarPorEmail('ninguem@fiapx.dev')).resolves.toBeNull();
  });

  it('dois cadastros simultâneos com o mesmo e-mail: só um entra', async () => {
    const u = usuario();
    const resultados = await Promise.allSettled([
      repo.criar({ ...u, id: 'a' }),
      repo.criar({ ...u, id: 'b' }),
      repo.criar({ ...u, id: 'c' }),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of resultados.filter((r) => r.status === 'rejected'))
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(EmailJaCadastradoError);
  });

  it('conta as falhas, bloqueia no máximo e zera a contagem', async () => {
    const u = usuario();
    await repo.criar(u);
    await expect(repo.registrarFalha(u.email, 3, 1_000)).resolves.toBe(1);
    await expect(repo.registrarFalha(u.email, 3, 1_000)).resolves.toBe(2);
    await expect(repo.registrarFalha(u.email, 3, 1_000)).resolves.toBe(3);
    await expect(repo.buscarPorEmail(u.email)).resolves.toMatchObject({
      falhasDeLogin: 0,
      bloqueadoAte: 1_000,
    });

    await repo.zerarFalhas(u.email);
    const depois = await repo.buscarPorEmail(u.email);
    expect(depois?.falhasDeLogin).toBe(0);
    expect(depois).not.toHaveProperty('bloqueadoAte');
  });

  it('falhas simultâneas são todas contadas', async () => {
    const u = usuario();
    await repo.criar(u);
    await Promise.all(Array.from({ length: 4 }, () => repo.registrarFalha(u.email, 100, 1)));
    await expect(repo.buscarPorEmail(u.email)).resolves.toMatchObject({ falhasDeLogin: 4 });
  });

  it('muitas falhas simultâneas na fronteira bloqueiam uma vez só', async () => {
    const u = usuario();
    await repo.criar(u);
    await Promise.all(Array.from({ length: 6 }, () => repo.registrarFalha(u.email, 3, 5_000)));
    await expect(repo.buscarPorEmail(u.email)).resolves.toMatchObject({ bloqueadoAte: 5_000 });
  });

  it('não cria usuário fantasma ao registrar falha ou zerar um e-mail inexistente', async () => {
    await expect(repo.registrarFalha('fantasma@fiapx.dev', 3, 1)).rejects.toThrow();
    await expect(repo.zerarFalhas('fantasma@fiapx.dev')).rejects.toThrow();
    await expect(repo.buscarPorEmail('fantasma@fiapx.dev')).resolves.toBeNull();
  });

  it('troca o hash só se o gravado ainda for o esperado', async () => {
    const u = usuario();
    await repo.criar(u);
    await repo.atualizarSenhaHash(u.email, u.senhaHash, '$2b$12$novo');
    await expect(repo.buscarPorEmail(u.email)).resolves.toMatchObject({ senhaHash: '$2b$12$novo' });

    // Hash esperado desatualizado: não sobrescreve e não lança.
    await repo.atualizarSenhaHash(u.email, u.senhaHash, '$2b$12$outro');
    await expect(repo.buscarPorEmail(u.email)).resolves.toMatchObject({ senhaHash: '$2b$12$novo' });
  });

  it('erro que não é de condição passa adiante', async () => {
    const semTabela = new RepositorioDeUsuariosDynamoDB(dynamo, 'tabela-que-nao-existe');
    await expect(semTabela.criar(usuario())).rejects.toMatchObject({
      name: 'ResourceNotFoundException',
    });
  });
});
