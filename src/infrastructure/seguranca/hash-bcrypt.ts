import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { GeradorDeHash } from '../../domain/portas/seguranca';

/**
 * bcrypt em JavaScript puro (`bcryptjs`): o bundle da Lambda fica sem binário
 * nativo, que teria de ser compilado para a arquitetura do runtime.
 */
export class HashBcrypt implements GeradorDeHash {
  private ficticio?: Promise<string>;

  constructor(private readonly custo: number) {}

  gerar(senha: string): Promise<string> {
    return bcrypt.hash(senha, this.custo);
  }

  comparar(senha: string, hash: string): Promise<boolean> {
    return bcrypt.compare(senha, hash);
  }

  async compararComFicticio(senha: string): Promise<void> {
    await bcrypt.compare(senha, await this.hashFicticio());
  }

  /**
   * Gera o hash fictício uma vez por instância. Chamado no início da função, para o
   * primeiro e-mail inexistente não demorar o dobro e se denunciar.
   */
  hashFicticio(): Promise<string> {
    this.ficticio ??= bcrypt.hash(randomUUID(), this.custo);
    return this.ficticio;
  }
}
