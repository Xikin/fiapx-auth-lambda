import { dadosDeCadastro } from '../domain/credenciais';
import type { RepositorioDeUsuarios } from '../domain/portas/repositorio-de-usuarios';
import type { GeradorDeHash, GeradorDeId, Relogio } from '../domain/portas/seguranca';
import { publico, type UsuarioPublico } from '../domain/usuario';
import { validar } from './validar';

export interface DependenciasDoCadastro {
  usuarios: RepositorioDeUsuarios;
  hash: GeradorDeHash;
  ids: GeradorDeId;
  relogio: Relogio;
}

/**
 * Cria a conta. O e-mail é a chave da tabela e a gravação é condicional, então
 * dois cadastros simultâneos com o mesmo e-mail não criam duas contas.
 */
export class CadastrarUsuarioUseCase {
  constructor(private readonly deps: DependenciasDoCadastro) {}

  async execute(entrada: unknown): Promise<UsuarioPublico> {
    const { nome, email, senha } = validar(dadosDeCadastro, entrada);
    const usuario = {
      id: this.deps.ids.novo(),
      email,
      nome,
      senhaHash: await this.deps.hash.gerar(senha),
      criadoEm: this.deps.relogio.agora().toISOString(),
      falhasDeLogin: 0,
    };
    await this.deps.usuarios.criar(usuario);
    return publico(usuario);
  }
}
