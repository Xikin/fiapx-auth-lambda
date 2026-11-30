import {
  EmissorDeTokenJose,
  VerificadorDeTokenJose,
} from '../../src/infrastructure/seguranca/tokens';
import { criarAutorizador } from '../../src/presentation/autorizador';
import { eventoDoAutorizador } from '../support/eventos';
import { RelogioFixo, loggerEmMemoria } from '../support/fakes';

const CONFIG = {
  segredo: 'z'.repeat(32),
  emissor: 'fiapx-auth',
  audiencia: 'fiapx-video-api',
  validadeSegundos: 600,
};

function montar() {
  const relogio = new RelogioFixo(new Date());
  const logger = loggerEmMemoria();
  return {
    logger,
    emissor: new EmissorDeTokenJose(CONFIG, relogio),
    autorizar: criarAutorizador(new VerificadorDeTokenJose(CONFIG, relogio), logger),
  };
}

describe('autorizador do API Gateway', () => {
  it('libera token válido e repassa sub e e-mail à integração', async () => {
    const { emissor, autorizar } = montar();
    const { token } = await emissor.emitir({ id: 'u1', email: 'ana@fiapx.dev', nome: 'Ana' });
    await expect(autorizar(eventoDoAutorizador(`Bearer ${token}`))).resolves.toEqual({
      isAuthorized: true,
      context: { sub: 'u1', email: 'ana@fiapx.dev' },
    });
  });

  it.each([
    ['sem cabeçalho', undefined],
    ['sem o prefixo Bearer', 'abc.def.ghi'],
    ['com outro esquema', 'Basic YWRtaW46YWRtaW4='],
    ['com caracteres fora de um JWT', 'Bearer a.b.c d'],
  ])('nega %s', async (_caso, cabecalho) => {
    const { autorizar, logger } = montar();
    await expect(autorizar(eventoDoAutorizador(cabecalho))).resolves.toMatchObject({
      isAuthorized: false,
    });
    expect(logger.registros.at(-1)?.campos['motivo']).toBe('cabecalho_ausente_ou_invalido');
  });

  it('nega token com assinatura inválida e registra o motivo', async () => {
    const { emissor, autorizar, logger } = montar();
    const { token } = await emissor.emitir({ id: 'u1', email: 'ana@fiapx.dev', nome: 'Ana' });
    const adulterado = `${token.slice(0, -2)}xx`;
    await expect(autorizar(eventoDoAutorizador(`Bearer ${adulterado}`))).resolves.toMatchObject({
      isAuthorized: false,
    });
    expect(logger.registros.at(-1)?.campos).toMatchObject({ evento: 'token_recusado' });
  });
});
