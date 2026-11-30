# ADR-0013: Autorizador Lambda no API Gateway

**Status:** Aceita

## Contexto

O ADR 0005 diz que o API Gateway rejeita requisições sem token válido antes de chegarem ao
cluster. O autorizador JWT nativo do HTTP API só aceita tokens assinados com chave pública e
publicada (JWKS, RS256). O FIAP X usa HS256 com segredo compartilhado.

## Decisão

- Um **autorizador Lambda** (tipo `REQUEST`, resposta simples, payload 2.0) no mesmo pacote da
  função de login (`index.autorizar`), em uma função separada de 256 MB, sem acesso ao banco.
- Ele aplica **as mesmas regras da Video API**: só HS256, `iss`, `aud`, `exp`, `sub` e `iat`
  obrigatórios, formato de `sub` e `email`, e validade de no máximo 24 h. Um teste confere que o
  token emitido aqui passa no verificador da API (fast-jwt com as mesmas opções).
- Sem o cabeçalho `Authorization`, o próprio gateway responde 401 sem chamar a função.
- O resultado fica em cache por 60 segundos para o mesmo token.

## Consequências

- Uma requisição sem token válido não chega ao EKS: menos carga e menos superfície na API.
- A Video API continua validando o token (defesa em profundidade e uso dentro do cluster ou no
  Docker Compose, onde não há gateway).
- Por causa do cache, um token vencido pode passar pelo gateway por até 60 s. A API o recusa.
- Trocar para RS256 com JWKS (evolução já citada no ADR 0005) permitiria o autorizador nativo e
  eliminaria esta função.
