import type { Usuario } from '../usuario';

export interface RepositorioDeUsuarios {
  buscarPorEmail(email: string): Promise<Usuario | null>;
  /** Grava um usuário novo. Lança `EmailJaCadastradoError` se o e-mail já existe. */
  criar(usuario: Usuario): Promise<void>;
  /**
   * Conta uma senha errada. Ao chegar em `maximoDeFalhas`, bloqueia o login até
   * `bloquearAte` e zera a contagem. Devolve as falhas depois da conta.
   */
  registrarFalha(email: string, maximoDeFalhas: number, bloquearAte: number): Promise<number>;
  /** Zera as falhas e o bloqueio depois de um login certo. */
  zerarFalhas(email: string): Promise<void>;
  /**
   * Troca o hash da senha, só se o gravado ainda for `hashAtual`: se outra escrita
   * chegou antes, não faz nada (não sobrescreve um hash mais novo).
   */
  atualizarSenhaHash(email: string, hashAtual: string, hashNovo: string): Promise<void>;
}
