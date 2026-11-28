import { AutenticarUsuarioUseCase } from '../../src/application/autenticar-usuario.use-case';
import {
  CredenciaisInvalidasError,
  DadosInvalidosError,
  LoginBloqueadoError,
} from '../../src/domain/erros';
import {
  EmissorFalso,
  HashFalso,
  RelogioFixo,
  RepositorioEmMemoria,
  loggerEmMemoria,
} from '../support/fakes';

const POLITICA = { maximoDeFalhas: 3, bloqueioSegundos: 600 };

async function montar() {
  const usuarios = new RepositorioEmMemoria();
  const hash = new HashFalso();
  const tokens = new EmissorFalso();
  const relogio = new RelogioFixo();
  const logger = loggerEmMemoria();
  await usuarios.criar({
    id: 'u1',
    email: 'ana@fiapx.dev',
    nome: 'Ana',
    senhaHash: await hash.gerar('certa1234'),
    criadoEm: relogio.agora().toISOString(),
    falhasDeLogin: 0,
  });
  const caso = new AutenticarUsuarioUseCase({ usuarios, hash, tokens, relogio, logger }, POLITICA);
  return { usuarios, hash, tokens, relogio, logger, caso };
}

describe('AutenticarUsuarioUseCase', () => {
  it('com a senha certa emite o token e devolve o usuário', async () => {
    const { caso, tokens, usuarios, logger } = await montar();
    const sessao = await caso.execute({ email: ' ANA@fiapx.dev', senha: 'certa1234' });

    expect(sessao).toEqual({
      token: 'token-de-u1',
      tipo: 'Bearer',
      expiraEmSegundos: 3600,
      usuario: { id: 'u1', email: 'ana@fiapx.dev', nome: 'Ana' },
    });
    expect(tokens.emitidos).toHaveLength(1);
    // Sem falhas anteriores, o login não grava nada.
    expect(usuarios.zerados).toBe(0);
    expect(logger.registros.at(-1)?.campos).toMatchObject({ evento: 'login_realizado' });
  });

  it('e-mail inexistente: compara com o hash fictício e dá a mesma resposta de senha errada', async () => {
    const { caso, hash } = await montar();
    const erro = await caso
      .execute({ email: 'ninguem@fiapx.dev', senha: 'qualquer' })
      .catch((e: unknown) => e);
    const outro = await caso
      .execute({ email: 'ana@fiapx.dev', senha: 'tentativaQ7w' })
      .catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(CredenciaisInvalidasError);
    expect(outro).toBeInstanceOf(CredenciaisInvalidasError);
    expect((erro as Error).message).toBe((outro as Error).message);
    expect(hash.comparacoesFicticias).toBe(1);
  });

  it('bloqueia depois do máximo de senhas erradas, mesmo com a senha certa', async () => {
    const { caso, usuarios, relogio, logger } = await montar();
    for (let i = 0; i < POLITICA.maximoDeFalhas; i++)
      await expect(
        caso.execute({ email: 'ana@fiapx.dev', senha: 'tentativaQ7w' }),
      ).rejects.toBeInstanceOf(CredenciaisInvalidasError);

    expect(usuarios.itens.get('ana@fiapx.dev')?.bloqueadoAte).toBe(relogio.segundos + 600);
    relogio.avancar(60);
    const erro = await caso
      .execute({ email: 'ana@fiapx.dev', senha: 'certa1234' })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(LoginBloqueadoError);
    expect((erro as LoginBloqueadoError).segundosRestantes).toBe(540);
    expect((erro as Error).message).toContain('9 min');
    expect(logger.registros.map((r) => r.campos['evento'])).toContain('login_bloqueado');
    // Nenhum registro de log carrega a senha.
    expect(JSON.stringify(logger.registros)).not.toMatch(/certa1234|tentativaQ7w/);
  });

  it('passado o bloqueio, a senha certa entra e zera a contagem', async () => {
    const { caso, usuarios, relogio } = await montar();
    for (let i = 0; i < POLITICA.maximoDeFalhas; i++)
      await caso.execute({ email: 'ana@fiapx.dev', senha: 'tentativaQ7w' }).catch(() => undefined);
    relogio.avancar(601);

    await expect(
      caso.execute({ email: 'ana@fiapx.dev', senha: 'certa1234' }),
    ).resolves.toMatchObject({ token: 'token-de-u1' });
    expect(usuarios.zerados).toBe(1);
    expect(usuarios.itens.get('ana@fiapx.dev')?.bloqueadoAte).toBeUndefined();
  });

  it('login certo depois de algumas falhas zera a contagem', async () => {
    const { caso, usuarios } = await montar();
    await caso.execute({ email: 'ana@fiapx.dev', senha: 'tentativaQ7w' }).catch(() => undefined);
    await caso.execute({ email: 'ana@fiapx.dev', senha: 'certa1234' });
    expect(usuarios.itens.get('ana@fiapx.dev')?.falhasDeLogin).toBe(0);
    expect(usuarios.zerados).toBe(1);
  });

  it('recusa corpo sem e-mail ou senha', async () => {
    const { caso } = await montar();
    await expect(caso.execute({ email: 'ana@fiapx.dev' })).rejects.toBeInstanceOf(
      DadosInvalidosError,
    );
  });
});
