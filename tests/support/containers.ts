import { LocalstackContainer, type StartedLocalStackContainer } from '@testcontainers/localstack';

/** A mesma imagem do docker-compose da Video API. */
export const IMAGEM_LOCALSTACK = 'localstack/localstack:4.0';

export async function iniciarDynamoDB(): Promise<{
  container: StartedLocalStackContainer;
  endpoint: string;
}> {
  const container = await new LocalstackContainer(IMAGEM_LOCALSTACK)
    .withEnvironment({ SERVICES: 'dynamodb' })
    .start();
  // O SDK exige credenciais mesmo no LocalStack, que aceita qualquer uma.
  process.env.AWS_ACCESS_KEY_ID ??= 'test';
  process.env.AWS_SECRET_ACCESS_KEY ??= 'test';
  return { container, endpoint: container.getConnectionUri() };
}
