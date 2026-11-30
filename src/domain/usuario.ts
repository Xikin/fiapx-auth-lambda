/** Usuário como fica guardado. O e-mail, já normalizado, é a chave da tabela. */
export interface Usuario {
  id: string;
  email: string;
  nome: string;
  senhaHash: string;
  criadoEm: string;
  /** Senhas erradas seguidas desde o último login certo ou o último bloqueio. */
  falhasDeLogin: number;
  /** Até quando o login fica recusado, em segundos desde a época. */
  bloqueadoAte?: number;
}

/** O que vai no token e volta ao cliente. Nunca inclui o hash da senha. */
export interface UsuarioPublico {
  id: string;
  email: string;
  nome: string;
}

export function publico({ id, email, nome }: Usuario): UsuarioPublico {
  return { id, email, nome };
}

/** Segundos que ainda faltam de bloqueio; 0 quando o login está liberado. */
export function segundosDeBloqueio(usuario: Usuario, agoraSegundos: number): number {
  return Math.max(0, (usuario.bloqueadoAte ?? 0) - agoraSegundos);
}
