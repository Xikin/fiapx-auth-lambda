import { dadosDeLogin } from '../domain/credenciais';
import { CredenciaisInvalidasError, LoginBloqueadoError } from '../domain/erros';
import type { Logger } from '../domain/portas/logger';
import type { RepositorioDeUsuarios } from '../domain/portas/repositorio-de-usuarios';
import type {
  EmissorDeToken,
  GeradorDeHash,
  Relogio,
  TokenEmitido,
} from '../domain/portas/seguranca';
import { publico, segundosDeBloqueio, type Usuario, type UsuarioPublico } from '../domain/usuario';
import { validar } from './validar';

export interface PoliticaDeLogin {
  /** Senhas erradas seguidas até o bloqueio. */
  maximoDeFalhas: number;
  /** Quanto tempo o login fica bloqueado depois disso. */
  bloqueioSegundos: number;
}

export interface DependenciasDoLogin {
  usuarios: RepositorioDeUsuarios;
  hash: GeradorDeHash;
  tokens: EmissorDeToken;
  relogio: Relogio;
  logger: Logger;
}

export interface Sessao extends TokenEmitido {
  usuario: UsuarioPublico;
}

/**
 * Confere e-mail e senha e emite o JWT que a Video API aceita (ADR 0005).
 *
 * Defesas contra adivinhação de senha, além do limite do API Gateway:
 * - e-mail inexistente e senha errada dão a mesma resposta e levam o mesmo tempo;
 * - depois de `maximoDeFalhas` senhas erradas seguidas, o login da conta fica
 *   bloqueado por `bloqueioSegundos`, mesmo com a senha certa.
 */
export class AutenticarUsuarioUseCase {
  constructor(
    private readonly deps: DependenciasDoLogin,
    private readonly politica: PoliticaDeLogin,
  ) {}

  async execute(entrada: unknown): Promise<Sessao> {
    const { email, senha } = validar(dadosDeLogin, entrada);
    const { usuarios, hash, tokens, logger } = this.deps;
    const agora = Math.floor(this.deps.relogio.agora().getTime() / 1000);

    const usuario = await usuarios.buscarPorEmail(email);
    if (!usuario) {
      await hash.compararComFicticio(senha);
      logger.warn({ evento: 'login_recusado', motivo: 'email_inexistente' }, 'login recusado');
      throw new CredenciaisInvalidasError();
    }

    const bloqueio = segundosDeBloqueio(usuario, agora);
    if (bloqueio > 0) {
      logger.warn(
        { evento: 'login_bloqueado', usuarioId: usuario.id, segundosRestantes: bloqueio },
        'login recusado: conta bloqueada por senhas erradas',
      );
      throw new LoginBloqueadoError(bloqueio);
    }

    if (!(await hash.comparar(senha, usuario.senhaHash))) {
      const falhas = await usuarios.registrarFalha(
        email,
        this.politica.maximoDeFalhas,
        agora + this.politica.bloqueioSegundos,
      );
      logger.warn(
        { evento: 'login_recusado', motivo: 'senha_incorreta', usuarioId: usuario.id, falhas },
        'login recusado',
      );
      throw new CredenciaisInvalidasError();
    }

    // Só grava quando há o que zerar: o login comum não paga uma escrita a mais.
    if (usuario.falhasDeLogin > 0 || usuario.bloqueadoAte !== undefined)
      await usuarios.zerarFalhas(email);
    if (hash.precisaAtualizar(usuario.senhaHash)) await this.atualizarHash(usuario, senha);

    const dados = publico(usuario);
    const sessao = await tokens.emitir(dados);
    logger.info({ evento: 'login_realizado', usuarioId: usuario.id }, 'login realizado');
    return { ...sessao, usuario: dados };
  }

  /**
   * Refaz no custo atual o hash gravado com outro custo. Uma falha aqui não derruba o
   * login: o hash antigo continua valendo e o próximo login certo tenta de novo.
   */
  private async atualizarHash(usuario: Usuario, senha: string): Promise<void> {
    const { usuarios, hash, logger } = this.deps;
    try {
      const novo = await hash.gerar(senha);
      await usuarios.atualizarSenhaHash(usuario.email, usuario.senhaHash, novo);
      logger.info({ evento: 'hash_atualizado', usuarioId: usuario.id }, 'hash refeito');
    } catch (erro) {
      const motivo = erro instanceof Error ? erro.message : String(erro);
      logger.warn(
        { evento: 'hash_nao_atualizado', usuarioId: usuario.id, erro: motivo },
        'hash não refeito; fica o antigo',
      );
    }
  }
}
