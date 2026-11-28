# Usuários do cadastro e login (ADR 0011). O e-mail normalizado é a chave: a
# unicidade vem da própria tabela, sem índice e sem leitura antes da escrita.
resource "aws_dynamodb_table" "usuarios" {
  #checkov:skip=CKV_AWS_119:Criptografada com a chave gerenciada pela AWS (aws/dynamodb); chave própria (CMK) custa US$ 1/mês e a LabRole do Academy não administra KMS.
  name         = "${local.name}-usuarios"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "email"

  attribute {
    name = "email"
    type = "S"
  }

  server_side_encryption {
    enabled = true
  }

  # Restaura a tabela em qualquer segundo dos últimos 35 dias.
  point_in_time_recovery {
    enabled = true
  }

  deletion_protection_enabled = var.environment == "prod"
}
