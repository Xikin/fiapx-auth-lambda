import { dadosDeCadastro, dadosDeLogin, normalizarEmail } from '../../src/domain/credenciais';

const valido = { nome: 'Ana Souza', email: 'ana@fiapx.dev', senha: 'segredo123' };

describe('credenciais', () => {
  it('normaliza o e-mail: sem espaços nas pontas e em minúsculas', () => {
    expect(normalizarEmail('  Ana@FIAPX.dev ')).toBe('ana@fiapx.dev');
    expect(dadosDeCadastro.parse({ ...valido, email: ' Ana@Fiapx.DEV' }).email).toBe(
      'ana@fiapx.dev',
    );
  });

  it('aceita nomes com acento, apóstrofo e hífen, e apara espaços', () => {
    expect(dadosDeCadastro.parse({ ...valido, nome: "  João D'Ávila-Neto " }).nome).toBe(
      "João D'Ávila-Neto",
    );
  });

  it.each([
    ['e-mail sem domínio', { email: 'ana@' }, 'email'],
    [
      'e-mail com quebra de linha (injeção no SMTP)',
      { email: 'ana@fiapx.dev\nBcc: x@y.z' },
      'email',
    ],
    ['e-mail longo demais', { email: `${'a'.repeat(250)}@x.io` }, 'email'],
    ['senha curta', { senha: '1234567' }, 'senha'],
    ['senha acima de 72 bytes (o bcrypt ignoraria o resto)', { senha: 'é'.repeat(37) }, 'senha'],
    ['nome com HTML', { nome: '<script>' }, 'nome'],
    ['nome vazio', { nome: '   ' }, 'nome'],
    ['senha que não é texto', { senha: 12345678 }, 'senha'],
  ])('recusa %s', (_caso, mudanca, campo) => {
    const r = dadosDeCadastro.safeParse({ ...valido, ...mudanca });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0])).toContain(campo);
  });

  it('aceita senha de exatamente 72 bytes', () => {
    expect(dadosDeCadastro.safeParse({ ...valido, senha: 'a'.repeat(72) }).success).toBe(true);
  });

  it('no login não aplica a política de cadastro à senha', () => {
    expect(dadosDeLogin.safeParse({ email: 'ana@fiapx.dev', senha: '1' }).success).toBe(true);
    expect(dadosDeLogin.safeParse({ email: 'ana@fiapx.dev', senha: '' }).success).toBe(false);
    expect(dadosDeLogin.safeParse({ email: 'ana@fiapx.dev', senha: 'a'.repeat(289) }).success).toBe(
      false,
    );
  });

  it('no login recusa senha acima de 72 bytes (o bcrypt truncaria e aceitaria o sufixo)', () => {
    const login = (senha: string) => dadosDeLogin.safeParse({ email: 'ana@fiapx.dev', senha });
    expect(login('a'.repeat(72)).success).toBe(true);
    expect(login('é'.repeat(36)).success).toBe(true); // 72 bytes em UTF-8
    expect(login('a'.repeat(72) + 'sufixo').success).toBe(false);
    expect(login('é'.repeat(37)).success).toBe(false); // 74 bytes
  });

  it('formas Unicode equivalentes do e-mail viram a mesma conta', () => {
    const composto = 'josé@fiapx.dev';
    const decomposto = 'josé@fiapx.dev';
    expect(composto).not.toBe(decomposto);
    expect(normalizarEmail(decomposto)).toBe(normalizarEmail(composto));
    expect(normalizarEmail('ＡＮＡ@fiapx.dev')).toBe('ana@fiapx.dev'); // letras de largura total
  });
});
