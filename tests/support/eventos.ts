import type { APIGatewayProxyEventV2, APIGatewayRequestAuthorizerEventV2 } from 'aws-lambda';

export function eventoHttp(
  metodo: string,
  caminho: string,
  corpo?: unknown,
  extra: Partial<APIGatewayProxyEventV2> = {},
): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: `${metodo} ${caminho}`,
    rawPath: caminho,
    rawQueryString: '',
    headers: { 'content-type': 'application/json' },
    body:
      corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    isBase64Encoded: false,
    requestContext: {
      requestId: 'req-1',
      http: { method: metodo, path: caminho },
    },
    ...extra,
  } as unknown as APIGatewayProxyEventV2;
}

export function eventoDoAutorizador(authorization?: string): APIGatewayRequestAuthorizerEventV2 {
  return {
    version: '2.0',
    type: 'REQUEST',
    routeArn: 'arn:aws:execute-api:us-east-1:123456789012:abc/$default/GET/videos',
    identitySource: authorization ? [authorization] : [],
    routeKey: 'GET /videos',
    rawPath: '/videos',
    rawQueryString: '',
    headers: authorization ? { authorization } : {},
    requestContext: { requestId: 'req-1', http: { method: 'GET', path: '/videos' } },
  } as unknown as APIGatewayRequestAuthorizerEventV2;
}

export const CONTEXTO = { awsRequestId: 'aws-1' };
