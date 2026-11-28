import {
  comContextoDeLog,
  criarLogger,
  mensagemDe,
} from '../../src/infrastructure/observabilidade/logger';

describe('logger', () => {
  it('escreve uma linha JSON com nível, serviço, campos e mensagem', () => {
    const linhas: string[] = [];
    criarLogger('info', { ambiente: 'teste' }, (l) => linhas.push(l)).warn({ evento: 'x' }, 'oi');
    expect(JSON.parse(linhas[0]!)).toMatchObject({
      level: 'warn',
      service: 'fiapx-auth-lambda',
      ambiente: 'teste',
      evento: 'x',
      msg: 'oi',
    });
  });

  it('descarta o que está abaixo do nível mínimo e herda campos no filho', () => {
    const linhas: string[] = [];
    const logger = criarLogger('warn', {}, (l) => linhas.push(l));
    logger.info({}, 'some');
    logger.filho({ idRequisicao: 'r1' }).error({}, 'fica');
    expect(linhas).toHaveLength(1);
    expect(JSON.parse(linhas[0]!)).toMatchObject({ level: 'error', idRequisicao: 'r1' });
  });

  it('inclui os campos do contexto da requisição, inclusive depois de um await', async () => {
    const linhas: string[] = [];
    const logger = criarLogger('info', {}, (l) => linhas.push(l));
    await comContextoDeLog({ idRequisicao: 'r9', ip: '203.0.113.7' }, async () => {
      await Promise.resolve();
      logger.warn({ evento: 'login_recusado' }, 'dentro');
    });
    logger.info({}, 'fora');
    expect(JSON.parse(linhas[0]!)).toMatchObject({
      idRequisicao: 'r9',
      ip: '203.0.113.7',
      evento: 'login_recusado',
    });
    expect(JSON.parse(linhas[1]!)).not.toHaveProperty('idRequisicao');
  });

  it('escreve no stdout por padrão', () => {
    const espiao = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    criarLogger().info({}, 'padrão');
    expect(espiao).toHaveBeenCalledWith(expect.stringContaining('"msg":"padrão"'));
    espiao.mockRestore();
  });

  it('mensagemDe aceita Error e qualquer outra coisa', () => {
    expect(mensagemDe(new Error('falhou'))).toBe('falhou');
    expect(mensagemDe(42)).toBe('42');
  });
});
