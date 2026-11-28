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

  /**
   * `!==` e não `<`: um hash de custo diferente também demora diferente do fictício,
   * e essa diferença de tempo voltaria a separar e-mail inexistente de conta real.
   */
  precisaAtualizar(hash: string): boolean {
    return bcrypt.getRounds(hash) !== this.custo;
  }

  async compararComFicticio(senha: string): Promise<void> {
    await bcrypt.compare(senha, await this.hashFicticio());
  }

  /**
   * Gera o hash fictício uma vez por instância. Chamado no início da função, para o
   * primeiro e-mail inexistente não demorar o dobro e se denunciar.
   *
   * Uma falha não fica guardada: se ficasse, todo e-mail inexistente daria 500 enquanto
   * a senha errada dá 401, e a diferença voltaria a revelar quais e-mails têm conta.
   */
  hashFicticio(): Promise<string> {
    this.ficticio ??= bcrypt.hash(randomUUID(), this.custo).catch((erro: unknown) => {
      this.ficticio = undefined;
      throw erro;
    });
    return this.ficticio;
  }
}
