locals {
  funcoes = {
    # Cadastro e login: lê e grava a tabela de usuários.
    auth = {
      handler      = "index.handler"
      descricao    = "Cadastro, login e emissão do JWT do FIAP X"
      memoria      = var.lambda_memoria_mb
      concorrencia = var.lambda_reserved_concurrency
    }
    # Autorizador do API Gateway: só confere o token, sem acesso ao banco.
    autorizador = {
      handler      = "index.autorizar"
      descricao    = "Autorizador do API Gateway: valida o JWT antes de chegar à Video API"
      memoria      = 256
      concorrencia = -1
    }
  }

  ambiente_comum = {
    NODE_ENV     = "production"
    JWT_SECRET   = var.jwt_secret
    JWT_ISSUER   = "fiapx-auth"
    JWT_AUDIENCE = "fiapx-video-api"
  }

  ambiente = {
    auth = merge(local.ambiente_comum, {
      TABELA_USUARIOS         = aws_dynamodb_table.usuarios.name
      JWT_VALIDADE_SEGUNDOS   = tostring(var.jwt_validade_segundos)
      BCRYPT_CUSTO            = tostring(var.bcrypt_custo)
      LOGIN_MAXIMO_FALHAS     = tostring(var.login_maximo_falhas)
      LOGIN_BLOQUEIO_SEGUNDOS = tostring(var.login_bloqueio_segundos)
    })
    autorizador = local.ambiente_comum
  }
}

resource "aws_cloudwatch_log_group" "funcao" {
  #checkov:skip=CKV_AWS_158:Logs sem dados sensíveis (sem senha, hash ou token); CMK fora do alcance da LabRole.
  #checkov:skip=CKV_AWS_338:Retenção curta de propósito no Academy; ajustável por log_retention_days.
  for_each          = local.funcoes
  name              = "/aws/lambda/${local.name}-${each.key}"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "funcao" {
  #checkov:skip=CKV_AWS_117:Fora da VPC de propósito: só fala com DynamoDB e não precisa de NAT (ADR 0011).
  #checkov:skip=CKV_AWS_116:Invocação síncrona pelo API Gateway; DLQ só vale para invocação assíncrona.
  #checkov:skip=CKV_AWS_173:Variáveis criptografadas com a chave gerenciada da Lambda; CMK fora do alcance da LabRole.
  #checkov:skip=CKV_AWS_272:Assinatura de código exige AWS Signer, indisponível no Academy; o pacote vem do pipeline.
  for_each = local.funcoes

  function_name = "${local.name}-${each.key}"
  description   = each.value.descricao
  role          = data.aws_iam_role.lab.arn
  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = each.value.handler

  filename         = var.lambda_zip_path
  source_code_hash = filebase64sha256(var.lambda_zip_path)

  memory_size                    = each.value.memoria
  timeout                        = var.lambda_timeout_s
  reserved_concurrent_executions = each.value.concorrencia

  environment {
    variables = local.ambiente[each.key]
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.funcao[each.key].name
  }

  tracing_config {
    mode = "Active"
  }
}

# Cada função só pode ser invocada pelo que de fato a usa: a de login, pelas rotas
# /auth/*; o autorizador, só como autorizador. Com `/*`, qualquer rota nova do gateway
# apontada por engano para uma delas seria aceita.
resource "aws_lambda_permission" "gateway" {
  for_each = {
    auth        = "${aws_apigatewayv2_api.gateway.execution_arn}/*/*/auth/*"
    autorizador = "${aws_apigatewayv2_api.gateway.execution_arn}/authorizers/${aws_apigatewayv2_authorizer.jwt.id}"
  }
  # Nome novo + create_before_destroy: a permissão nova entra antes de a antiga sair,
  # sem janela em que o gateway receba 500 durante o apply.
  statement_id  = "AllowInvokeFromApiGateway-${each.key}"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.funcao[each.key].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = each.value

  lifecycle {
    create_before_destroy = true
  }
}
