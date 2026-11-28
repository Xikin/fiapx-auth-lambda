import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { FORMATO_EMAIL, TAMANHO_MAXIMO_EMAIL } from '../../domain/credenciais';
import type { EmissorDeToken, Relogio, TokenEmitido } from '../../domain/portas/seguranca';
import type { UsuarioPublico } from '../../domain/usuario';

export interface ConfiguracaoDoToken {
  segredo: string;
  emissor: string;
  audiencia: string;
  validadeSegundos: number;
}

/** O mesmo formato que a Video API exige: `sub` vira pasta no S3 (`videos/<sub>/...`). */
const FORMATO_SUB = /^[A-Za-z0-9._:-]{1,128}$/;

/** Teto de validade aceito na verificação, o mesmo padrão da API (24 h). */
export const VALIDADE_MAXIMA_SEGUNDOS = 24 * 60 * 60;

function chave(segredo: string) {
  return new TextEncoder().encode(segredo);
}

/**
 * Emite o JWT HS256 do ADR 0005: `sub` (id), `email`, `iss`, `aud`, `iat`, `exp`
 * e `jti`. O `jti` não é conferido hoje; fica para uma futura lista de revogação.
 */
export class EmissorDeTokenJose implements EmissorDeToken {
  private readonly chave: Uint8Array;

  constructor(
    private readonly config: ConfiguracaoDoToken,
    private readonly relogio: Relogio,
  ) {
    this.chave = chave(config.segredo);
  }

  async emitir(usuario: UsuarioPublico): Promise<TokenEmitido> {
    const agora = Math.floor(this.relogio.agora().getTime() / 1000);
    const token = await new SignJWT({ email: usuario.email })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(usuario.id)
      .setIssuer(this.config.emissor)
      .setAudience(this.config.audiencia)
      .setIssuedAt(agora)
      .setExpirationTime(agora + this.config.validadeSegundos)
      .setJti(randomUUID())
      .sign(this.chave);
    return { token, tipo: 'Bearer', expiraEmSegundos: this.config.validadeSegundos };
  }
}

export interface UsuarioDoToken {
  id: string;
  email: string;
}

/**
 * Confere o token com as mesmas regras da Video API, para o API Gateway barrar na
 * borda exatamente o que a API barraria.
 */
export class VerificadorDeTokenJose {
  private readonly chave: Uint8Array;

  constructor(
    private readonly config: Omit<ConfiguracaoDoToken, 'validadeSegundos'>,
    private readonly relogio: Relogio,
  ) {
    this.chave = chave(config.segredo);
  }

  async verificar(token: string): Promise<UsuarioDoToken> {
    const agora = this.relogio.agora();
    const { payload } = await jwtVerify(token, this.chave, {
      // Só HS256: recusa `alg: none` e a troca de algoritmo.
      algorithms: ['HS256'],
      issuer: this.config.emissor,
      audience: this.config.audiencia,
      // Sem `exp` obrigatório, um token sem expiração valeria para sempre.
      requiredClaims: ['exp', 'sub', 'iat'],
      currentDate: agora,
    });
    const { sub, email, exp } = payload;
    if (typeof sub !== 'string' || !FORMATO_SUB.test(sub))
      throw new Error('sub ausente ou fora do formato');
    if (
      typeof email !== 'string' ||
      email.length > TAMANHO_MAXIMO_EMAIL ||
      !FORMATO_EMAIL.test(email)
    )
      throw new Error('email ausente ou fora do formato');
    if (typeof exp !== 'number' || exp - agora.getTime() / 1000 > VALIDADE_MAXIMA_SEGUNDOS)
      throw new Error('validade do token acima do máximo aceito');
    return { id: sub, email };
  }
}
