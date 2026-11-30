import { z } from 'zod';

const comum = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  LOG_LEVEL: z.enum(['info', 'warn', 'error']).default('info'),
  /** Segredo compartilhado com a Video API (ADR 0005). Gere com `openssl rand -hex 32`. */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa ter pelo menos 32 caracteres'),
  JWT_ISSUER: z.string().min(1).default('fiapx-auth'),
  JWT_AUDIENCE: z.string().min(1).default('fiapx-video-api'),
};

/** O autorizador do API Gateway só confere tokens: não precisa da tabela. */
const esquemaDoAutorizador = z.object(comum);

const esquemaDaFuncao = z.object({
  ...comum,
  AWS_REGION: z.string().min(1).default('us-east-1'),
  TABELA_USUARIOS: z.string().min(3),
  /** LocalStack no ambiente local e nos testes; vazio na AWS. */
  DYNAMODB_ENDPOINT: z.url().optional(),
  /** Validade do token. A API recusa acima de 24 h (`JWT_VALIDADE_MAXIMA_SEGUNDOS`). */
  JWT_VALIDADE_SEGUNDOS: z.coerce.number().int().min(60).max(86_400).default(3_600),
  /**
   * Custo do bcrypt (2^custo rodadas). 12 leva cerca de 0,3 s num notebook e 0,5 s
   * numa Lambda de 1 GB: aceitável no login e caro para quem tenta milhões de senhas.
   */
  BCRYPT_CUSTO: z.coerce.number().int().min(10).max(15).default(12),
  LOGIN_MAXIMO_FALHAS: z.coerce.number().int().min(1).max(100).default(5),
  LOGIN_BLOQUEIO_SEGUNDOS: z.coerce.number().int().min(1).max(86_400).default(900),
});

export type EnvDoAutorizador = z.infer<typeof esquemaDoAutorizador>;
export type Env = z.infer<typeof esquemaDaFuncao>;

/** Lança um erro que lista as variáveis com problema, sem os valores (podem ser segredos). */
function carregar<S extends z.ZodType>(esquema: S, fonte: NodeJS.ProcessEnv): z.infer<S> {
  const resultado = esquema.safeParse(fonte);
  if (resultado.success) return resultado.data;
  const problemas = resultado.error.issues
    .map((i) => `${i.path.join('.')}: ${i.message}`)
    .join('; ');
  throw new Error(`Configuração inválida: ${problemas}`);
}

export const carregarEnv = (fonte: NodeJS.ProcessEnv = process.env): Env =>
  carregar(esquemaDaFuncao, fonte);

export const carregarEnvDoAutorizador = (
  fonte: NodeJS.ProcessEnv = process.env,
): EnvDoAutorizador => carregar(esquemaDoAutorizador, fonte);
