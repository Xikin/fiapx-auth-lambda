# fiapx-auth-lambda

**Cadastro, login e emissão do JWT** do FIAP X, em AWS Lambda, e o **API Gateway** que fica na
frente de todo o sistema. Hackathon SOAT — Fase 5.

| Repositório                                                             | Papel                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------ |
| [fiapx-video-api](https://github.com/Xikin/fiapx-video-api)             | Envio, status e download dos vídeos; ADRs gerais |
| [fiapx-video-processor](https://github.com/Xikin/fiapx-video-processor) | Worker que extrai os frames e gera o zip         |
| **fiapx-auth-lambda** (este)                                            | Cadastro, login, JWT e API Gateway               |
| [fiapx-infra-k8s](https://github.com/Xikin/fiapx-infra-k8s)             | VPC, EKS, ECR, RabbitMQ                          |
| [fiapx-infra-db](https://github.com/Xikin/fiapx-infra-db)               | RDS PostgreSQL                                   |

## Arquitetura

```mermaid
flowchart LR
    cliente(["Usuário"])
    subgraph aws["AWS · us-east-1"]
        subgraph gw["API Gateway HTTP API"]
            r1["POST /auth/cadastro<br/>POST /auth/login"]
            r2["ANY /videos e /videos/*"]
        end
        auth["Lambda auth<br/>Node.js 22 · fora da VPC"]
        autz["Lambda autorizador"]
        ddb[("DynamoDB<br/>usuários")]
        api["Video API no EKS"]
    end
    cliente --> r1 --> auth --> ddb
    cliente -->|"Bearer token"| r2
    r2 -.->|"confere o token"| autz
    r2 --> api
```

1. O usuário se cadastra e faz login em `/auth/*`. A Lambda guarda a senha em bcrypt no DynamoDB e
   devolve um JWT HS256 de 1 hora.
2. Nas rotas `/videos`, o autorizador confere o token antes de a requisição sair do gateway. Sem
   token válido, a resposta é 401 e a Video API nem é chamada.
3. A Video API confere o token de novo, com as mesmas regras
   ([ADR 0005](https://github.com/Xikin/fiapx-video-api/blob/main/docs/adr/0005-autenticacao-jwt.md)).

O código segue a mesma Clean Architecture dos outros serviços: `domain` (regras e portas),
`application` (casos de uso), `infrastructure` (DynamoDB, bcrypt, JWT, logs) e `presentation`
(roteador HTTP e autorizador). `src/handler.ts` é a raiz de composição da Lambda.

## Contrato

### `POST /auth/cadastro`

```jsonc
// requisição
{ "nome": "Ana Souza", "email": "ana@fiapx.dev", "senha": "pelo-menos-8" }
// 201
{ "usuario": { "id": "7f1c2c1e-…", "email": "ana@fiapx.dev", "nome": "Ana Souza" } }
```

### `POST /auth/login`

```jsonc
// requisição
{ "email": "ana@fiapx.dev", "senha": "pelo-menos-8" }
// 200
{
  "token": "eyJhbGciOiJIUzI1NiIs…",
  "tipo": "Bearer",
  "expiraEmSegundos": 3600,
  "usuario": { "id": "7f1c2c1e-…", "email": "ana@fiapx.dev", "nome": "Ana Souza" }
}
```

| Status | `code`                     | Quando                                                                 |
| ------ | -------------------------- | ---------------------------------------------------------------------- |
| 400    | `INVALID_BODY`             | o corpo não é JSON                                                     |
| 401    | `INVALID_CREDENTIALS`      | e-mail inexistente ou senha errada (mesma resposta)                    |
| 409    | `EMAIL_ALREADY_REGISTERED` | já existe conta com o e-mail                                           |
| 413    | `PAYLOAD_TOO_LARGE`        | corpo acima de 8 KB                                                    |
| 415    | `UNSUPPORTED_MEDIA_TYPE`   | `content-type` diferente de `application/json`                         |
| 422    | `VALIDATION_ERROR`         | campos inválidos, listados em `errors`                                 |
| 429    | `LOGIN_LOCKED`             | 5 senhas erradas seguidas; o cabeçalho `Retry-After` diz quando tentar |
| 500    | `INTERNAL_ERROR`           | erro inesperado (detalhe só no log)                                    |

Os erros seguem o formato da Video API: `{ statusCode, code, message }`. Toda resposta traz
`x-request-id`, `cache-control: no-store`, `x-content-type-options: nosniff` e
`strict-transport-security`. O `x-request-id` enviado pelo cliente só é usado se tiver até 64
caracteres entre letras, dígitos e `._:=-`; fora disso, vale o id da AWS.

### Token

```jsonc
{
  "sub": "7f1c2c1e-…", // id do usuário; a API usa como pasta no S3
  "email": "ana@fiapx.dev", // destinatário dos avisos de falha
  "iss": "fiapx-auth",
  "aud": "fiapx-video-api",
  "iat": 1764331200,
  "exp": 1764334800,
  "jti": "…",
}
```

## Segurança

Detalhes no [ADR 0012](docs/adr/0012-protecao-do-login.md).

- bcrypt custo 12; senhas de 8 caracteres até 72 bytes (o limite do bcrypt).
- E-mail inexistente e senha errada: mesma resposta e mesmo tempo (hash fictício).
- Bloqueio de 15 minutos por conta depois de 5 senhas erradas, com contagem atômica.
- Limite de 5 req/s nas rotas `/auth` no gateway e concorrência reservada na função.
- Nenhuma senha, hash ou token nos logs.

## Rodando local

O jeito mais simples é o Docker Compose da Video API, que já sobe esta função como servidor HTTP
na porta 3002, com o DynamoDB no LocalStack. Veja o README do
[fiapx-video-api](https://github.com/Xikin/fiapx-video-api#readme).

```bash
curl -s localhost:3002/auth/cadastro -H 'content-type: application/json' \
  -d '{"nome":"Ana","email":"ana@fiapx.dev","senha":"senha-local-1"}'
TOKEN=$(curl -s localhost:3002/auth/login -H 'content-type: application/json' \
  -d '{"email":"ana@fiapx.dev","senha":"senha-local-1"}' | jq -r .token)
curl -s localhost:3000/videos -H "authorization: Bearer $TOKEN"
```

Sozinho, com um LocalStack já no ar em `localhost:4566`:

```bash
npm ci
cp .env.example .env   # e troque o JWT_SECRET pelo mesmo da Video API
npm run dev
```

## Testes e qualidade

```bash
npm test          # unitários + integração com DynamoDB no LocalStack (Testcontainers), cobertura ≥ 80%
npm run lint
npm run typecheck
npm run build     # gera dist/lambda.zip
```

Um dos testes confere que o token emitido passa no verificador da Video API (fast-jwt com as
mesmas opções), para os dois lados não divergirem.

A esteira (`.github/workflows/ci.yml`) roda formatação, lint, tipos, testes com cobertura,
`terraform fmt/validate` e Checkov, `npm audit`, gitleaks, hadolint, Trivy, CodeQL e SonarQube
Cloud (quando há `SONAR_TOKEN`).

## Deploy

O Terraform em `terraform/` cria a tabela, as duas funções, o API Gateway com as rotas para a
Video API e o parâmetro `/fiapx/<env>/gateway/url` no SSM. O endereço da Video API vem de
`/fiapx/<env>/video-api/endpoint` (publicado pelo deploy da API) ou da variável
`video_api_endpoint`.

```bash
npm run build
cd terraform
terraform init \
  -backend-config="bucket=<bucket do state>" \
  -backend-config="region=us-east-1" \
  -backend-config="key=auth-lambda/prod/terraform.tfstate"
export TF_VAR_jwt_secret='<o MESMO JWT_SECRET da Video API>'
terraform apply
terraform output -raw exemplo_curl
```

O workflow `deploy.yml` faz o mesmo no merge em `main` (ou manualmente) e termina com um smoke
test: login sem dados deve dar 422 e `/videos` sem token deve dar 401. Sem os secrets abaixo, ele
é pulado com um aviso.

| Secret                                                            | Origem                                               |
| ----------------------------------------------------------------- | ---------------------------------------------------- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | Learner Lab → AWS Details → AWS CLI (expiram em 4 h) |
| `TF_STATE_BUCKET`                                                 | Bucket do state criado no `fiapx-infra-k8s`          |
| `JWT_SECRET`                                                      | **O mesmo** `JWT_SECRET` da Video API                |
| `SONAR_TOKEN`                                                     | Opcional, para a análise do SonarQube Cloud          |

> Se o `JWT_SECRET` divergir entre esta função e a Video API, o login funciona e toda chamada à
> API volta 401.

## Observabilidade

Logs JSON de uma linha no CloudWatch (`/aws/lambda/fiapx-<env>-auth` e `-autorizador`), access
logs do gateway com o id do usuário autorizado e X-Ray ativo nas funções. Eventos principais:
`login_realizado`, `login_recusado` (com o motivo), `login_bloqueado` e `token_recusado`.

## Decisões

- [ADR 0011](docs/adr/0011-usuarios-no-dynamodb-e-lambda-fora-da-vpc.md) — usuários no DynamoDB e Lambda fora da VPC
- [ADR 0012](docs/adr/0012-protecao-do-login.md) — proteção do cadastro e do login
- [ADR 0013](docs/adr/0013-autorizador-lambda-no-gateway.md) — autorizador Lambda no API Gateway
