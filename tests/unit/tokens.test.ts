import { createVerifier } from 'fast-jwt';
import { SignJWT, UnsecuredJWT } from 'jose';
import {
  EmissorDeTokenJose,
  VerificadorDeTokenJose,
  type ConfiguracaoDoToken,
} from '../../src/infrastructure/seguranca/tokens';
import { RelogioFixo } from '../support/fakes';

const CONFIG: ConfiguracaoDoToken = {
  segredo: 'x'.repeat(40),
  emissor: 'fiapx-auth',
  audiencia: 'fiapx-video-api',
  validadeSegundos: 3600,
};
const USUARIO = { id: '7f1c2c1e-5d1b-4b8e-9b55-1f3a0f6f8a10', email: 'ana@fiapx.dev', nome: 'Ana' };
const chave = new TextEncoder().encode(CONFIG.segredo);

function montar() {
  const relogio = new RelogioFixo(new Date());
  return {
    relogio,
    emissor: new EmissorDeTokenJose(CONFIG, relogio),
    verificador: new VerificadorDeTokenJose(CONFIG, relogio),
  };
}

/** Token assinado à mão, para montar os casos que o emissor nunca geraria. */
function assinar(claims: Record<string, unknown>, ajustar = (j: SignJWT) => j) {
  const agora = Math.floor(Date.now() / 1000);
  return ajustar(
    new SignJWT({ email: USUARIO.email, ...claims })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(USUARIO.id)
      .setIssuer(CONFIG.emissor)
      .setAudience(CONFIG.audiencia)
      .setIssuedAt(agora),
  ).sign(chave);
}

describe('tokens', () => {
  it('emite um token que o próprio verificador aceita', async () => {
    const { emissor, verificador } = montar();
    const { token, tipo, expiraEmSegundos } = await emissor.emitir(USUARIO);
    expect(tipo).toBe('Bearer');
    expect(expiraEmSegundos).toBe(3600);
    await expect(verificador.verificar(token)).resolves.toEqual({
      id: USUARIO.id,
      email: USUARIO.email,
    });
  });

  it('o token passa na verificação da Video API (fast-jwt com as mesmas opções)', async () => {
    const { emissor } = montar();
    const { token } = await emissor.emitir(USUARIO);
    // Espelha `src/presentation/http/plugins/autenticacao.ts` do fiapx-video-api.
    const verificarNaApi = createVerifier({
      key: CONFIG.segredo,
      allowedIss: CONFIG.emissor,
      allowedAud: CONFIG.audiencia,
      algorithms: ['HS256'],
      requiredClaims: ['exp', 'sub', 'iss', 'aud'],
    });
    const claims = verificarNaApi(token) as Record<string, unknown>;
    expect(claims).toMatchObject({ sub: USUARIO.id, email: USUARIO.email, iss: 'fiapx-auth' });
    expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(3600);
    expect(claims['jti']).toEqual(expect.any(String));
    expect(claims).not.toHaveProperty('nome');
  });

  it('recusa token vencido', async () => {
    const { emissor, verificador, relogio } = montar();
    const { token } = await emissor.emitir(USUARIO);
    relogio.avancar(3601);
    await expect(verificador.verificar(token)).rejects.toThrow(/exp/);
  });

  it.each([
    [
      'assinado com outro segredo',
      () =>
        new SignJWT({ email: USUARIO.email })
          .setProtectedHeader({ alg: 'HS256' })
          .setSubject(USUARIO.id)
          .setIssuer(CONFIG.emissor)
          .setAudience(CONFIG.audiencia)
          .setIssuedAt()
          .setExpirationTime('1h')
          .sign(new TextEncoder().encode('y'.repeat(40))),
    ],
    ['de outro emissor', () => assinar({}, (j) => j.setIssuer('outro').setExpirationTime('1h'))],
    [
      'para outra audiência',
      () => assinar({}, (j) => j.setAudience('outra').setExpirationTime('1h')),
    ],
    ['sem exp', () => assinar({})],
    ['com validade acima de 24 h', () => assinar({}, (j) => j.setExpirationTime('25h'))],
    [
      'com sub fora do formato',
      () => assinar({}, (j) => j.setSubject('../outro').setExpirationTime('1h')),
    ],
    ['sem e-mail', () => assinar({ email: undefined }, (j) => j.setExpirationTime('1h'))],
    [
      'com e-mail com quebra de linha',
      () => assinar({ email: 'a@b.c\nx' }, (j) => j.setExpirationTime('1h')),
    ],
    [
      'com alg none',
      async () =>
        new UnsecuredJWT({ email: USUARIO.email, sub: USUARIO.id })
          .setIssuer(CONFIG.emissor)
          .setAudience(CONFIG.audiencia)
          .setIssuedAt()
          .setExpirationTime('1h')
          .encode(),
    ],
    ['malformado', async () => 'nao.e.jwt'],
  ])('recusa token %s', async (_caso, gerar) => {
    const { verificador } = montar();
    await expect(verificador.verificar(await gerar())).rejects.toThrow();
  });
});
