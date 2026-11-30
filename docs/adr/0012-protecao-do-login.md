# ADR-0012: Proteção do cadastro e do login

**Status:** Aceita

## Contexto

O login é a porta de entrada e o alvo mais óbvio de adivinhação de senha. O plano previa
"senha com bcrypt, JWT curto e rate limit no login", no padrão da Fase 4.

## Decisão

- **Senha com bcrypt, custo 12** (`bcryptjs`, sem binário nativo no pacote). O cadastro exige
  pelo menos 8 caracteres e recusa senhas acima de **72 bytes**, o limite do bcrypt: acima dele o
  algoritmo ignora o resto em silêncio.
- **Mesma resposta e mesmo tempo** para e-mail inexistente e senha errada (`401
INVALID_CREDENTIALS`). Quando o e-mail não existe, a função compara a senha com um hash
  fictício do mesmo custo, para o tempo de resposta não denunciar quais e-mails têm conta.
- **Bloqueio por conta:** depois de 5 senhas erradas seguidas, o login daquela conta fica
  bloqueado por 15 minutos, mesmo com a senha certa (`429 LOGIN_LOCKED` com `Retry-After`). A
  contagem usa `ADD` atômico no DynamoDB, então tentativas simultâneas também contam.
- **Limite no gateway:** `/auth/login` e `/auth/cadastro` aceitam 5 requisições por segundo
  (rajada de 10), bem abaixo do resto da API. A função de login tem concorrência reservada de 10.
- **Token curto:** 1 hora, com `iss`, `aud`, `iat`, `exp` e `jti`. A API recusa validade acima
  de 24 h.
- **Nada sensível em log:** senha, hash e token nunca entram nos logs.
- **Contexto em todo log:** cada linha da requisição, inclusive as dos casos de uso, leva o id
  da requisição, a rota e o IP de origem (o `sourceIp` do gateway, nunca o `x-forwarded-for`).
  Sem o IP, não há como ver uma mesma origem testando senhas em muitas contas, o que o bloqueio
  por conta não pega.
- **Troca de custo sem migração:** quando o `BCRYPT_CUSTO` muda, o hash de cada usuário é refeito
  no próximo login certo, o único momento em que a senha está disponível. A troca é condicional
  (só se o hash gravado ainda for o lido) e, se falhar, o login segue com o hash antigo.
- **Só JSON:** cadastro e login recusam com `415` corpo que não seja `application/json`. Um
  `text/plain` é enviado pelo navegador de qualquer site sem preflight de CORS, e permitiria a
  uma página maliciosa criar contas ou bloquear logins a partir dos navegadores de quem a visita.

## Consequências

- O cadastro responde `409` para e-mail já usado, o que revela que a conta existe. Esconder isso
  exigiria confirmação por e-mail, fora do escopo. O limite do gateway torna a enumeração lenta.
- O bloqueio também revela, depois de 5 tentativas, que a conta existe, e permite que alguém
  bloqueie a conta de outra pessoa por 15 minutos. O tempo curto limita o dano. Contar falhas
  também para e-mails inexistentes esconderia isso, mas não vale a complexidade enquanto o
  cadastro responder `409`, que já revela a conta numa só requisição.
- O IP de origem é dado pessoal (LGPD). Fica só nos logs, pelo tempo de `log_retention_days`
  (14 dias), com a finalidade de detectar abuso.
- Depois de uma troca de custo, o primeiro login de cada usuário calcula dois hashes e leva
  cerca do dobro do tempo.
- O login leva cerca de 0,5 s numa Lambda de 1 GB. É aceitável numa operação feita uma vez por
  hora, e é o que torna caro testar milhões de senhas.
