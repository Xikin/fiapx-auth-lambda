# ADR-0011: Usuários no DynamoDB e Lambda fora da VPC

**Status:** Aceita

## Contexto

O enunciado pede o sistema protegido por usuário e senha. O ADR 0005 já define que o
`fiapx-auth-lambda` faz cadastro e login e emite o JWT que a Video API valida. Faltava decidir
onde guardar os usuários.

A opção natural seria o PostgreSQL da Video API. Só que uma Lambda que fala com o RDS precisa
rodar dentro da VPC, e a VPC do AWS Academy não tem NAT (custo). Dentro dela, a função não
alcança nada fora da VPC sem pagar VPC Endpoints. O tech_challenge passou por isso
([ADR-0006 do oficina-auth-lambda](https://github.com/Xikin/oficina-auth-lambda/blob/main/docs/adr/0006-segredos-da-lambda.md)).
Além disso, cada serviço deve ter o próprio dado: a API não precisa ler senhas.

## Decisão

- Tabela DynamoDB própria (`fiapx-<env>-usuarios`), sob demanda, com o **e-mail normalizado como
  chave de partição**. A gravação do cadastro é condicional (`attribute_not_exists(email)`),
  então o e-mail é único sem índice e sem leitura antes da escrita.
- A Lambda roda **fora da VPC**: só fala com o DynamoDB, que é um serviço público da AWS.
- Criptografia em repouso com a chave gerenciada da AWS, recuperação para um ponto no tempo
  (35 dias) e proteção contra exclusão em produção.
- Os segredos (`JWT_SECRET`) entram como variável de ambiente no `terraform apply`, como no
  tech_challenge.

## Consequências

- Custo zero parado e nenhuma dependência de rede: o login não depende do RDS nem do cluster.
- Só há acesso por e-mail. Buscar usuário por id exigiria um índice secundário.
- A troca de e-mail vira "apagar e recriar" o item. Não é um caso de uso do hackathon.
- No ambiente local, o DynamoDB roda no LocalStack que o Docker Compose da Video API já sobe.
