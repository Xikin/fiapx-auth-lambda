import type { UsuarioPublico } from '../usuario';

export interface GeradorDeHash {
  gerar(senha: string): Promise<string>;
  comparar(senha: string, hash: string): Promise<boolean>;
  /**
   * Compara com um hash que não confere, no mesmo custo dos reais. Usado quando o
   * e-mail não existe, para a resposta demorar o mesmo que uma senha errada.
   */
  compararComFicticio(senha: string): Promise<void>;
  /**
   * O hash foi gerado com outro custo (antes de uma troca do `BCRYPT_CUSTO`)? Nesse
   * caso o login refaz o hash, o único momento em que a senha está disponível.
   */
  precisaAtualizar(hash: string): boolean;
}

export interface TokenEmitido {
  token: string;
  tipo: 'Bearer';
  expiraEmSegundos: number;
}

export interface EmissorDeToken {
  emitir(usuario: UsuarioPublico): Promise<TokenEmitido>;
}

export interface Relogio {
  agora(): Date;
}

export interface GeradorDeId {
  novo(): string;
}
