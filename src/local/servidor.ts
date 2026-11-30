/**
 * Servidor HTTP para o ambiente local (Docker Compose): traduz a requisição no
 * evento do API Gateway e chama o mesmo roteador da Lambda. Na AWS quem faz esse
 * papel é o próprio API Gateway; este arquivo não vai para o pacote da Lambda.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { carregarEnv } from '../config/env';
import { montarCasos } from '../container';
import { criarTabelaDeUsuarios } from '../infrastructure/dynamodb/cliente';
import { criarLogger, mensagemDe } from '../infrastructure/observabilidade/logger';
import { TAMANHO_MAXIMO_CORPO, criarRoteador } from '../presentation/http';

const PORTA = Number(process.env.PORTA ?? 3002);

async function lerCorpo(req: IncomingMessage): Promise<string | null> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of req) {
    total += (parte as Buffer).length;
    // Lê um pouco além do limite para o roteador responder 413, sem guardar o resto.
    if (total > TAMANHO_MAXIMO_CORPO + 1) return 'x'.repeat(TAMANHO_MAXIMO_CORPO + 1);
    partes.push(parte as Buffer);
  }
  return partes.length ? Buffer.concat(partes).toString('utf8') : null;
}

async function iniciar() {
  const env = carregarEnv();
  const logger = criarLogger(env.LOG_LEVEL);
  const { casos, dynamo } = montarCasos(env, logger);
  if (process.env.CRIAR_TABELA_LOCAL === 'true') {
    await criarTabelaDeUsuarios(dynamo, env.TABELA_USUARIOS);
    logger.info({ evento: 'tabela_pronta', tabela: env.TABELA_USUARIOS }, 'tabela pronta');
  }
  const roteador = criarRoteador(casos, logger);

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}');
      return;
    }
    try {
      const id = randomUUID();
      const cabecalhos = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [
          k,
          Array.isArray(v) ? v.join(',') : (v ?? ''),
        ]),
      );
      const evento = {
        version: '2.0',
        routeKey: '$default',
        rawPath: url.pathname,
        rawQueryString: url.search.slice(1),
        headers: cabecalhos,
        body: await lerCorpo(req),
        isBase64Encoded: false,
        requestContext: {
          requestId: id,
          http: {
            method: req.method ?? 'GET',
            path: url.pathname,
            sourceIp: req.socket.remoteAddress ?? '',
          },
        },
      } as unknown as APIGatewayProxyEventV2;
      const r = await roteador(evento, { awsRequestId: id });
      res.writeHead(r.statusCode ?? 200, r.headers as Record<string, string>).end(r.body);
    } catch (erro) {
      logger.error({ evento: 'erro_servidor_local', erro: mensagemDe(erro) }, 'erro');
      res.writeHead(500).end();
    }
  });

  servidor.listen(PORTA, () =>
    logger.info({ evento: 'servidor_local_iniciado', porta: PORTA }, 'auth local no ar'),
  );
  const encerrar = () => servidor.close(() => process.exit(0));
  process.on('SIGTERM', encerrar);
  process.on('SIGINT', encerrar);
}

iniciar().catch((erro: unknown) => {
  console.error(mensagemDe(erro));
  process.exit(1);
});
