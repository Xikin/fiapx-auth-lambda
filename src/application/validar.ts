import type { z } from 'zod';
import { DadosInvalidosError } from '../domain/erros';

/** Valida com o schema e troca o erro do Zod pelo erro do domínio, campo a campo. */
export function validar<S extends z.ZodType>(schema: S, entrada: unknown): z.infer<S> {
  const resultado = schema.safeParse(entrada);
  if (resultado.success) return resultado.data;
  throw new DadosInvalidosError(
    resultado.error.issues.map((issue) => ({
      campo: issue.path.join('.') || '(corpo)',
      mensagem: issue.message,
    })),
  );
}
