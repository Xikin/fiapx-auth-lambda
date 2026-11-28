import { CadastrarUsuarioUseCase } from '../../src/application/cadastrar-usuario.use-case';
import { DadosInvalidosError, EmailJaCadastradoError } from '../../src/domain/erros';
import { HashFalso, RelogioFixo, RepositorioEmMemoria } from '../support/fakes';

function montar() {
  const usuarios = new RepositorioEmMemoria();
  const caso = new CadastrarUsuarioUseCase({
    usuarios,
    hash: new HashFalso(),
    relogio: new RelogioFixo(),
    ids: { novo: () => 'id-1' },
  });
  return { usuarios, caso };
}

describe('CadastrarUsuarioUseCase', () => {
  it('grava o usuário com a senha em hash e devolve só os dados públicos', async () => {
    const { usuarios, caso } = montar();
    const usuario = await caso.execute({
      nome: 'Ana',
      email: 'Ana@Fiapx.dev',
      senha: 'segredo123',
    });

    expect(usuario).toEqual({ id: 'id-1', email: 'ana@fiapx.dev', nome: 'Ana' });
    expect(usuarios.itens.get('ana@fiapx.dev')).toEqual({
      id: 'id-1',
      email: 'ana@fiapx.dev',
      nome: 'Ana',
      senhaHash: 'hash:segredo123',
      criadoEm: '2026-11-28T12:00:00.000Z',
      falhasDeLogin: 0,
    });
  });

  it('recusa e-mail já cadastrado, mesmo escrito de outro jeito', async () => {
    const { caso } = montar();
    await caso.execute({ nome: 'Ana', email: 'ana@fiapx.dev', senha: 'segredo123' });
    await expect(
      caso.execute({ nome: 'Outra', email: ' ANA@fiapx.dev', senha: 'outrasenha' }),
    ).rejects.toBeInstanceOf(EmailJaCadastradoError);
  });

  it('lista os campos inválidos', async () => {
    const { caso, usuarios } = montar();
    const erro = await caso.execute({ email: 'x', senha: '1' }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(DadosInvalidosError);
    expect((erro as DadosInvalidosError).campos.map((c) => c.campo).sort()).toEqual([
      'email',
      'nome',
      'senha',
    ]);
    expect(usuarios.itens.size).toBe(0);
  });

  it('corpo que não é objeto vira erro de validação', async () => {
    const { caso } = montar();
    const erro = await caso.execute('texto').catch((e: unknown) => e);
    expect((erro as DadosInvalidosError).campos).toEqual([
      { campo: '(corpo)', mensagem: expect.any(String) },
    ]);
  });
});
