import {
  CreateTableCommand,
  DynamoDBClient,
  ResourceInUseException,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export interface OpcoesDoDynamoDB {
  regiao: string;
  /** Só no ambiente local e nos testes (LocalStack). Na AWS fica vazio. */
  endpoint?: string;
}

export function criarClienteDynamoDB({ regiao, endpoint }: OpcoesDoDynamoDB) {
  const base = new DynamoDBClient({ region: regiao, ...(endpoint ? { endpoint } : {}) });
  // `removeUndefinedValues`: `bloqueadoAte` ausente não vira erro de serialização.
  return DynamoDBDocumentClient.from(base, { marshallOptions: { removeUndefinedValues: true } });
}

/**
 * Cria a tabela com a mesma chave do Terraform (`terraform/dynamodb.tf`). Usado no
 * ambiente local e nos testes; na AWS a tabela vem do Terraform.
 */
export async function criarTabelaDeUsuarios(cliente: DynamoDBDocumentClient, tabela: string) {
  try {
    await cliente.send(
      new CreateTableCommand({
        TableName: tabela,
        BillingMode: 'PAY_PER_REQUEST',
        AttributeDefinitions: [{ AttributeName: 'email', AttributeType: 'S' }],
        KeySchema: [{ AttributeName: 'email', KeyType: 'HASH' }],
      }),
    );
  } catch (erro) {
    if (!(erro instanceof ResourceInUseException)) throw erro;
  }
  await waitUntilTableExists({ client: cliente, maxWaitTime: 60 }, { TableName: tabela });
}
