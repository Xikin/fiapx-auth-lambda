import { carregarEnv, carregarEnvDoAutorizador } from '../../src/config/env';

const SEGREDO = 's'.repeat(32);

describe('env', () => {
  it('aplica os padrões', () => {
    expect(carregarEnv({ JWT_SECRET: SEGREDO, TABELA_USUARIOS: 'fiapx-usuarios' })).toMatchObject({
      NODE_ENV: 'production',
      JWT_ISSUER: 'fiapx-auth',
      JWT_AUDIENCE: 'fiapx-video-api',
      JWT_VALIDADE_SEGUNDOS: 3600,
      BCRYPT_CUSTO: 12,
      LOGIN_MAXIMO_FALHAS: 5,
      LOGIN_BLOQUEIO_SEGUNDOS: 900,
      AWS_REGION: 'us-east-1',
    });
  });

  it('lista as variáveis com problema sem mostrar valores', () => {
    let mensagem = '';
    try {
      carregarEnv({
        JWT_SECRET: 'curto-e-secreto',
        BCRYPT_CUSTO: '4',
        JWT_VALIDADE_SEGUNDOS: '90000',
      });
    } catch (erro) {
      mensagem = (erro as Error).message;
    }
    expect(mensagem).toContain('JWT_SECRET');
    expect(mensagem).toContain('TABELA_USUARIOS');
    expect(mensagem).toContain('BCRYPT_CUSTO');
    expect(mensagem).toContain('JWT_VALIDADE_SEGUNDOS');
    expect(mensagem).not.toContain('curto-e-secreto');
  });

  it('o autorizador não exige a tabela', () => {
    expect(carregarEnvDoAutorizador({ JWT_SECRET: SEGREDO })).toMatchObject({
      JWT_ISSUER: 'fiapx-auth',
    });
    expect(() => carregarEnvDoAutorizador({})).toThrow(/JWT_SECRET/);
  });
});
