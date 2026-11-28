import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  PutCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import { EmailJaCadastradoError } from '../../domain/erros';
import type { RepositorioDeUsuarios } from '../../domain/portas/repositorio-de-usuarios';
import type { Usuario } from '../../domain/usuario';

/** O item lido é conferido: um registro torto na tabela vira erro, não um login estranho. */
const itemDeUsuario = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  nome: z.string(),
  senhaHash: z.string().min(1),
  criadoEm: z.string(),
  falhasDeLogin: z.number().int().nonnegative().default(0),
  bloqueadoAte: z.number().int().optional(),
});

/**
 * Tabela com o e-mail normalizado como chave de partição. Sem índice secundário:
 * todo acesso é por e-mail, e a unicidade sai da própria chave.
 */
export class RepositorioDeUsuariosDynamoDB implements RepositorioDeUsuarios {
  constructor(
    private readonly cliente: DynamoDBDocumentClient,
    private readonly tabela: string,
  ) {}

  async buscarPorEmail(email: string): Promise<Usuario | null> {
    const { Item } = await this.cliente.send(
      // Leitura forte: logo depois de um bloqueio, a próxima tentativa já precisa vê-lo.
      new GetCommand({ TableName: this.tabela, Key: { email }, ConsistentRead: true }),
    );
    return Item ? itemDeUsuario.parse(Item) : null;
  }

  async criar(usuario: Usuario): Promise<void> {
    try {
      await this.cliente.send(
        new PutCommand({
          TableName: this.tabela,
          Item: usuario,
          ConditionExpression: 'attribute_not_exists(email)',
        }),
      );
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) throw new EmailJaCadastradoError();
      throw erro;
    }
  }

  async registrarFalha(email: string, maximoDeFalhas: number, bloquearAte: number) {
    // `ADD` é atômico: duas tentativas ao mesmo tempo contam duas falhas.
    const { Attributes } = await this.cliente.send(
      new UpdateCommand({
        TableName: this.tabela,
        Key: { email },
        UpdateExpression: 'ADD falhasDeLogin :um',
        ConditionExpression: 'attribute_exists(email)',
        ExpressionAttributeValues: { ':um': 1 },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    const falhas = Number(Attributes?.['falhasDeLogin'] ?? 0);
    if (falhas >= maximoDeFalhas) await this.bloquear(email, maximoDeFalhas, bloquearAte);
    return falhas;
  }

  async zerarFalhas(email: string): Promise<void> {
    await this.cliente.send(
      new UpdateCommand({
        TableName: this.tabela,
        Key: { email },
        UpdateExpression: 'SET falhasDeLogin = :zero REMOVE bloqueadoAte',
        ConditionExpression: 'attribute_exists(email)',
        ExpressionAttributeValues: { ':zero': 0 },
      }),
    );
  }

  async atualizarSenhaHash(email: string, hashAtual: string, hashNovo: string): Promise<void> {
    try {
      await this.cliente.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: { email },
          UpdateExpression: 'SET senhaHash = :novo',
          ConditionExpression: 'senhaHash = :atual',
          ExpressionAttributeValues: { ':novo': hashNovo, ':atual': hashAtual },
        }),
      );
    } catch (erro) {
      // Outra escrita trocou o hash antes: o dela vale.
      if (!(erro instanceof ConditionalCheckFailedException)) throw erro;
    }
  }

  /**
   * A condição evita que duas falhas simultâneas na fronteira bloqueiem duas vezes:
   * a segunda já encontra a contagem zerada e não faz nada.
   */
  private async bloquear(email: string, maximoDeFalhas: number, bloquearAte: number) {
    try {
      await this.cliente.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: { email },
          UpdateExpression: 'SET bloqueadoAte = :ate, falhasDeLogin = :zero',
          ConditionExpression: 'falhasDeLogin >= :maximo',
          ExpressionAttributeValues: { ':ate': bloquearAte, ':zero': 0, ':maximo': maximoDeFalhas },
        }),
      );
    } catch (erro) {
      if (!(erro instanceof ConditionalCheckFailedException)) throw erro;
    }
  }
}
