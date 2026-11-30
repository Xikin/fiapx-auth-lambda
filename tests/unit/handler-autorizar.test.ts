import { autorizar, handler, reiniciarParaTestes } from '../../src/handler';
import { eventoDoAutorizador, eventoHttp } from '../support/eventos';
import type { Context } from 'aws-lambda';

describe('pontos de entrada da Lambda', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
    reiniciarParaTestes();
  });

  it('autorizar lê o ambiente uma vez e nega sem token', async () => {
    process.env.JWT_SECRET = 'q'.repeat(32);
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    await expect(autorizar(eventoDoAutorizador())).resolves.toMatchObject({ isAuthorized: false });
    delete process.env.JWT_SECRET;
    // Já montado: não volta a ler o ambiente.
    await expect(autorizar(eventoDoAutorizador())).resolves.toMatchObject({ isAuthorized: false });
  });

  it('handler sem configuração falha com a lista das variáveis, sem montar nada', async () => {
    delete process.env.JWT_SECRET;
    delete process.env.TABELA_USUARIOS;
    await expect(
      handler(eventoHttp('POST', '/auth/login', {}), { awsRequestId: 'a' } as Context),
    ).rejects.toThrow(/JWT_SECRET.*TABELA_USUARIOS|TABELA_USUARIOS.*JWT_SECRET/);
  });
});
