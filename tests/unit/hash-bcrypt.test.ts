import bcrypt from 'bcryptjs';
import { HashBcrypt } from '../../src/infrastructure/seguranca/hash-bcrypt';

// Custo 4 só no teste: o comportamento é o mesmo e roda em milissegundos.
const hash = new HashBcrypt(4);

describe('HashBcrypt', () => {
  it('gera um hash bcrypt que confere só com a senha certa', async () => {
    const h = await hash.gerar('segredo123');
    expect(h).toMatch(/^\$2[aby]\$04\$/);
    expect(h).not.toContain('segredo123');
    await expect(hash.comparar('segredo123', h)).resolves.toBe(true);
    await expect(hash.comparar('segredo124', h)).resolves.toBe(false);
  });

  it('gera hashes diferentes para a mesma senha (sal aleatório)', async () => {
    expect(await hash.gerar('igual')).not.toBe(await hash.gerar('igual'));
  });

  it('o hash fictício é gerado uma vez, no mesmo custo, e nunca confere', async () => {
    const h = new HashBcrypt(4);
    const ficticio = await h.hashFicticio();
    expect(await h.hashFicticio()).toBe(ficticio);
    expect(ficticio).toMatch(/^\$2[aby]\$04\$/);
    await expect(h.compararComFicticio('qualquer')).resolves.toBeUndefined();
  });

  it('pede para refazer o hash gerado com outro custo, maior ou menor', async () => {
    expect(hash.precisaAtualizar(await hash.gerar('x'))).toBe(false);
    expect(hash.precisaAtualizar(await new HashBcrypt(5).gerar('x'))).toBe(true);
    expect(new HashBcrypt(5).precisaAtualizar(await hash.gerar('x'))).toBe(true);
  });

  it('não guarda a falha do hash fictício: a próxima chamada tenta de novo', async () => {
    const h = new HashBcrypt(4);
    const espiao = vi.spyOn(bcrypt, 'hash');
    espiao.mockImplementationOnce((() => Promise.reject(new Error('falhou'))) as never);
    await expect(h.hashFicticio()).rejects.toThrow('falhou');
    await expect(h.hashFicticio()).resolves.toMatch(/^\$2[aby]\$04\$/);
    espiao.mockRestore();
  });
});
