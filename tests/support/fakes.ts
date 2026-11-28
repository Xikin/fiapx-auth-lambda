import { EmailJaCadastradoError } from '../../src/domain/erros';
import type { Campos, Logger } from '../../src/domain/portas/logger';
import type { RepositorioDeUsuarios } from '../../src/domain/portas/repositorio-de-usuarios';
import type {
  EmissorDeToken,
  GeradorDeHash,
  Relogio,
  TokenEmitido,
} from '../../src/domain/portas/seguranca';
import type { Usuario, UsuarioPublico } from '../../src/domain/usuario';

export class RepositorioEmMemoria implements RepositorioDeUsuarios {
  readonly itens = new Map<string, Usuario>();
  zerados = 0;

  async buscarPorEmail(email: string) {
    const u = this.itens.get(email);
    return u ? { ...u } : null;
  }

  async criar(usuario: Usuario) {
    if (this.itens.has(usuario.email)) throw new EmailJaCadastradoError();
    this.itens.set(usuario.email, { ...usuario });
  }

  async registrarFalha(email: string, maximo: number, ate: number) {
    const u = this.itens.get(email)!;
    u.falhasDeLogin += 1;
    const falhas = u.falhasDeLogin;
    if (falhas >= maximo) {
      u.bloqueadoAte = ate;
      u.falhasDeLogin = 0;
    }
    return falhas;
  }

  async zerarFalhas(email: string) {
    const u = this.itens.get(email)!;
    u.falhasDeLogin = 0;
    delete u.bloqueadoAte;
    this.zerados += 1;
  }

  falharAoAtualizarHash = false;
  async atualizarSenhaHash(email: string, hashAtual: string, hashNovo: string) {
    if (this.falharAoAtualizarHash) throw new Error('DynamoDB fora do ar');
    const u = this.itens.get(email)!;
    if (u.senhaHash === hashAtual) u.senhaHash = hashNovo;
  }
}

/**
 * "Hash" reversível e instantâneo: o teste de unidade não paga o custo do bcrypt.
 * `hash:<senha>` é o custo atual; `antigo:<senha>` simula um hash de outro custo.
 */
export class HashFalso implements GeradorDeHash {
  comparacoesFicticias = 0;
  async gerar(senha: string) {
    return `hash:${senha}`;
  }
  async comparar(senha: string, hash: string) {
    return hash === `hash:${senha}` || hash === `antigo:${senha}`;
  }
  precisaAtualizar(hash: string) {
    return !hash.startsWith('hash:');
  }
  async compararComFicticio() {
    this.comparacoesFicticias += 1;
  }
}

export class EmissorFalso implements EmissorDeToken {
  readonly emitidos: UsuarioPublico[] = [];
  async emitir(usuario: UsuarioPublico): Promise<TokenEmitido> {
    this.emitidos.push(usuario);
    return { token: `token-de-${usuario.id}`, tipo: 'Bearer', expiraEmSegundos: 3600 };
  }
}

export class RelogioFixo implements Relogio {
  constructor(public atual = new Date('2026-11-28T12:00:00Z')) {}
  agora() {
    return this.atual;
  }
  avancar(segundos: number) {
    this.atual = new Date(this.atual.getTime() + segundos * 1000);
  }
  get segundos() {
    return Math.floor(this.atual.getTime() / 1000);
  }
}

export interface Registro {
  nivel: 'info' | 'warn' | 'error';
  campos: Campos;
  mensagem: string;
}

export function loggerEmMemoria(
  registros: Registro[] = [],
  base: Campos = {},
): Logger & {
  registros: Registro[];
} {
  const anotar = (nivel: Registro['nivel']) => (campos: Campos, mensagem: string) =>
    registros.push({ nivel, campos: { ...base, ...campos }, mensagem });
  return {
    registros,
    info: anotar('info'),
    warn: anotar('warn'),
    error: anotar('error'),
    filho: (campos) => loggerEmMemoria(registros, { ...base, ...campos }),
  };
}
