import { z } from 'zod';

/** Mesmo limite da API (RFC 5321). */
const TAMANHO_MAXIMO_EMAIL = 254;

/**
 * A mesma checagem da Video API (`plugins/autenticacao.ts`): um e-mail que a API
 * recusaria no token não pode ser cadastrado aqui. Bloqueia espaços, quebras de linha
 * e caracteres de cabeçalho, que virariam injeção no SMTP dos avisos de falha.
 */
const FORMATO_EMAIL = /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\]+\.[^\s@<>()[\]",;:\\]+$/;

/**
 * O bcrypt só usa os primeiros 72 bytes da senha e ignora o resto em silêncio:
 * duas senhas longas com o mesmo começo virariam a mesma. Recusar é mais honesto.
 */
export const TAMANHO_MAXIMO_SENHA_BYTES = 72;
export const TAMANHO_MINIMO_SENHA = 8;

/** Letras, marcas, espaços e pontuação comum de nomes; nada de controle nem HTML. */
const FORMATO_NOME = /^[\p{L}\p{M}' .-]+$/u;

/** Minúsculas e sem espaços nas pontas: `Ana@Fiapx.dev ` e `ana@fiapx.dev` são a mesma conta. */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

const email = z
  .string({ error: 'Informe o e-mail' })
  .transform(normalizarEmail)
  .pipe(
    z
      .string()
      .max(TAMANHO_MAXIMO_EMAIL, 'E-mail longo demais')
      .regex(FORMATO_EMAIL, 'E-mail inválido'),
  );

const senha = z
  .string({ error: 'Informe a senha' })
  .min(TAMANHO_MINIMO_SENHA, `A senha precisa ter pelo menos ${TAMANHO_MINIMO_SENHA} caracteres`)
  .refine(
    (s) => Buffer.byteLength(s, 'utf8') <= TAMANHO_MAXIMO_SENHA_BYTES,
    `A senha pode ter no máximo ${TAMANHO_MAXIMO_SENHA_BYTES} bytes`,
  );

export const dadosDeCadastro = z.object({
  nome: z
    .string({ error: 'Informe o nome' })
    .trim()
    .min(1, 'Informe o nome')
    .max(100, 'Nome longo demais')
    .regex(FORMATO_NOME, 'O nome só pode ter letras, espaços, apóstrofo, ponto e hífen'),
  email,
  senha,
});

/**
 * No login a senha não passa pelas regras de cadastro: dizer "senha curta demais"
 * ensinaria a política a quem tenta adivinhar. Só limita o tamanho, para o bcrypt
 * não trabalhar em vão.
 */
export const dadosDeLogin = z.object({
  email,
  senha: z
    .string({ error: 'Informe a senha' })
    .min(1, 'Informe a senha')
    .max(TAMANHO_MAXIMO_SENHA_BYTES * 4, 'Senha longa demais'),
});

export type DadosDeCadastro = z.infer<typeof dadosDeCadastro>;
export type DadosDeLogin = z.infer<typeof dadosDeLogin>;
