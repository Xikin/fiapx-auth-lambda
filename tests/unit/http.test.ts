import { AutenticarUsuarioUseCase } from '../../src/application/autenticar-usuario.use-case';
import { CadastrarUsuarioUseCase } from '../../src/application/cadastrar-usuario.use-case';
import { TAMANHO_MAXIMO_CORPO, criarRoteador } from '../../src/presentation/http';
import { CONTEXTO, eventoHttp } from '../support/eventos';
import {
  EmissorFalso,
  HashFalso,
  RelogioFixo,
  RepositorioEmMemoria,
  loggerEmMemoria,
} from '../support/fakes';

function montar() {
  const usuarios = new RepositorioEmMemoria();
  const hash = new HashFalso();
  const relogio = new RelogioFixo();
  const logger = loggerEmMemoria();
  const casos = {
    cadastrar: new CadastrarUsuarioUseCase({ usuarios, hash, relogio, ids: { novo: () => 'u1' } }),
    autenticar: new AutenticarUsuarioUseCase(
      { usuarios, hash, relogio, logger, tokens: new EmissorFalso() },
      { maximoDeFalhas: 2, bloqueioSegundos: 300 },
    ),
  };
  return { casos, logger, rotear: criarRoteador(casos, logger) };
}

const ANA = { nome: 'Ana', email: 'ana@fiapx.dev', senha: 'segredo123' };
const corpo = (r: { body?: string }) => JSON.parse(r.body ?? '{}');

describe('roteador HTTP', () => {
  it('POST /auth/cadastro responde 201 com o usuário, sem cache', async () => {
    const { rotear } = montar();
    const r = await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    expect(r.statusCode).toBe(201);
    expect(corpo(r)).toEqual({ usuario: { id: 'u1', email: 'ana@fiapx.dev', nome: 'Ana' } });
    expect(r.headers).toMatchObject({ 'cache-control': 'no-store', 'x-request-id': 'req-1' });
  });

  it('POST /auth/login responde 200 com o token', async () => {
    const { rotear } = montar();
    await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    const r = await rotear(
      eventoHttp('POST', '/auth/login', { email: ANA.email, senha: ANA.senha }),
      CONTEXTO,
    );
    expect(r.statusCode).toBe(200);
    expect(corpo(r)).toMatchObject({ token: 'token-de-u1', tipo: 'Bearer', usuario: { id: 'u1' } });
  });

  it('409 no e-mail repetido e 401 na senha errada, no formato de erro da API', async () => {
    const { rotear } = montar();
    await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    const repetido = await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    expect(repetido.statusCode).toBe(409);
    expect(corpo(repetido)).toEqual({
      statusCode: 409,
      code: 'EMAIL_ALREADY_REGISTERED',
      message: expect.any(String),
    });
    const errada = await rotear(
      eventoHttp('POST', '/auth/login', { email: ANA.email, senha: 'x' }),
      CONTEXTO,
    );
    expect(errada.statusCode).toBe(401);
    expect(corpo(errada).code).toBe('INVALID_CREDENTIALS');
  });

  it('429 com Retry-After quando o login está bloqueado', async () => {
    const { rotear } = montar();
    await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    const login = (senha: string) =>
      rotear(eventoHttp('POST', '/auth/login', { email: ANA.email, senha }), CONTEXTO);
    await login('x');
    await login('x');
    const r = await login(ANA.senha);
    expect(r.statusCode).toBe(429);
    expect(r.headers?.['retry-after']).toBe('300');
  });

  it('422 lista os campos inválidos', async () => {
    const { rotear } = montar();
    const r = await rotear(eventoHttp('POST', '/auth/cadastro', { email: 'x' }), CONTEXTO);
    expect(r.statusCode).toBe(422);
    expect(
      corpo(r)
        .errors.map((e: { campo: string }) => e.campo)
        .sort(),
    ).toEqual(['email', 'nome', 'senha']);
  });

  it('400 para corpo que não é JSON e 413 para corpo grande demais', async () => {
    const { rotear } = montar();
    const invalido = await rotear(eventoHttp('POST', '/auth/login', '{nao json'), CONTEXTO);
    expect(invalido.statusCode).toBe(400);
    expect(corpo(invalido).code).toBe('INVALID_BODY');
    const grande = await rotear(
      eventoHttp('POST', '/auth/login', 'x'.repeat(TAMANHO_MAXIMO_CORPO + 1)),
      CONTEXTO,
    );
    expect(grande.statusCode).toBe(413);
  });

  it('lê corpo em base64 e aceita barra no fim do caminho', async () => {
    const { rotear } = montar();
    const r = await rotear(
      eventoHttp('POST', '/auth/cadastro/', Buffer.from(JSON.stringify(ANA)).toString('base64'), {
        isBase64Encoded: true,
      }),
      CONTEXTO,
    );
    expect(r.statusCode).toBe(201);
  });

  it('corpo vazio vira erro de validação, não erro interno', async () => {
    const { rotear } = montar();
    const r = await rotear(eventoHttp('POST', '/auth/login'), CONTEXTO);
    expect(r.statusCode).toBe(422);
  });

  it('404 para rota ou método desconhecido', async () => {
    const { rotear } = montar();
    expect((await rotear(eventoHttp('GET', '/auth/login'), CONTEXTO)).statusCode).toBe(404);
    expect((await rotear(eventoHttp('POST', '/outra'), CONTEXTO)).statusCode).toBe(404);
  });

  it('usa o x-request-id do cliente e, sem ele, o id do contexto', async () => {
    const { rotear } = montar();
    const comCabecalho = await rotear(
      eventoHttp('POST', '/x', undefined, { headers: { 'x-request-id': 'cliente-1' } }),
      CONTEXTO,
    );
    expect(comCabecalho.headers?.['x-request-id']).toBe('cliente-1');
    const evento = eventoHttp('POST', '/x');
    delete (evento.requestContext as { requestId?: string }).requestId;
    expect((await rotear(evento, CONTEXTO)).headers?.['x-request-id']).toBe('aws-1');
  });

  it('erro inesperado vira 500 genérico e fica no log', async () => {
    const { casos, logger, rotear } = montar();
    vi.spyOn(casos.cadastrar, 'execute').mockRejectedValue(new Error('DynamoDB fora do ar'));
    const r = await rotear(eventoHttp('POST', '/auth/cadastro', ANA), CONTEXTO);
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain('DynamoDB');
    expect(logger.registros.at(-1)).toMatchObject({
      nivel: 'error',
      campos: { evento: 'erro_interno', erro: 'DynamoDB fora do ar', rota: 'POST /auth/cadastro' },
    });
  });
});
