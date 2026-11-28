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

## Consequências

- O cadastro responde `409` para e-mail já usado, o que revela que a conta existe. Esconder isso
  exigiria confirmação por e-mail, fora do escopo. O limite do gateway torna a enumeração lenta.
- O bloqueio também revela, depois de 5 tentativas, que a conta existe, e permite que alguém
  bloqueie a conta de outra pessoa por 15 minutos. O tempo curto limita o dano.
- O login leva cerca de 0,5 s numa Lambda de 1 GB. É aceitável numa operação feita uma vez por
  hora, e é o que torna caro testar milhões de senhas.
