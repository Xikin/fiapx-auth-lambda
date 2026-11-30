export interface CampoInvalido {
  campo: string;
  mensagem: string;
}

/** Erro que vira resposta HTTP com código e mensagem próprios. */
export abstract class ErroDeAutenticacao extends Error {
  abstract readonly status: number;
  abstract readonly codigo: string;

  constructor(mensagem: string) {
    super(mensagem);
    this.name = new.target.name;
  }
}

export class DadosInvalidosError extends ErroDeAutenticacao {
  readonly status = 422;
  readonly codigo = 'VALIDATION_ERROR';

  constructor(readonly campos: CampoInvalido[]) {
    super('Dados inválidos');
  }
}

export class EmailJaCadastradoError extends ErroDeAutenticacao {
  readonly status = 409;
  readonly codigo = 'EMAIL_ALREADY_REGISTERED';

  constructor() {
    super('Já existe uma conta com este e-mail');
  }
}

/**
 * E-mail inexistente e senha errada dão a mesma resposta, para o login não
 * servir de consulta de quais e-mails têm conta.
 */
export class CredenciaisInvalidasError extends ErroDeAutenticacao {
  readonly status = 401;
  readonly codigo = 'INVALID_CREDENTIALS';

  constructor() {
    super('E-mail ou senha incorretos');
  }
}

export class LoginBloqueadoError extends ErroDeAutenticacao {
  readonly status = 429;
  readonly codigo = 'LOGIN_LOCKED';

  constructor(readonly segundosRestantes: number) {
    super(
      `Muitas tentativas com senha errada. Tente de novo em ${Math.ceil(segundosRestantes / 60)} min.`,
    );
  }
}
