# Ponto único de entrada (ADR 0005): /auth/* vai para a Lambda; /videos* vai para a
# Video API no EKS, só com token válido, conferido pelo autorizador.
resource "aws_apigatewayv2_api" "gateway" {
  name          = "${local.name}-gateway"
  description   = "Gateway do FIAP X: autenticação e roteamento para a Video API"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins  = var.cors_allow_origins
    allow_methods  = ["GET", "POST", "OPTIONS"]
    allow_headers  = ["content-type", "authorization", "x-request-id"]
    expose_headers = ["x-request-id", "retry-after"]
    max_age        = 300
  }
}

# Aviso (não bloqueia o apply): em produção, CORS só para origens HTTPS. O padrão
# `http://localhost:5173` serve ao desenvolvimento do front e não deve ir para prod.
check "cors_em_producao" {
  assert {
    condition = var.environment != "prod" || alltrue([
      for origem in var.cors_allow_origins : startswith(origem, "https://")
    ])
    error_message = "Em prod, cors_allow_origins deve ter só origens https:// (hoje: ${join(", ", var.cors_allow_origins)})."
  }
}

resource "aws_apigatewayv2_integration" "auth" {
  api_id                 = aws_apigatewayv2_api.gateway.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.funcao["auth"].invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = var.lambda_timeout_s * 1000
}

resource "aws_apigatewayv2_route" "auth" {
  #checkov:skip=CKV_AWS_309:Cadastro e login são as rotas que entregam o token; não há como exigir um antes.
  for_each  = toset(["POST /auth/cadastro", "POST /auth/login"])
  api_id    = aws_apigatewayv2_api.gateway.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.auth.id}"
}

resource "aws_apigatewayv2_authorizer" "jwt" {
  api_id                            = aws_apigatewayv2_api.gateway.id
  name                              = "${local.name}-jwt"
  authorizer_type                   = "REQUEST"
  authorizer_uri                    = aws_lambda_function.funcao["autorizador"].invoke_arn
  authorizer_payload_format_version = "2.0"
  enable_simple_responses           = true
  # Sem o cabeçalho, o gateway responde 401 sem nem chamar a função.
  identity_sources                 = ["$request.header.Authorization"]
  authorizer_result_ttl_in_seconds = var.autorizador_cache_segundos
}

# HTTP API não tem autorizador JWT para HS256 (o nativo exige JWKS), por isso o autorizador é uma Lambda.
resource "aws_apigatewayv2_integration" "video_api" {
  for_each = {
    raiz  = "http://${local.video_api_endpoint}/videos"
    proxy = "http://${local.video_api_endpoint}/videos/{proxy}"
  }
  api_id               = aws_apigatewayv2_api.gateway.id
  integration_type     = "HTTP_PROXY"
  integration_method   = "ANY"
  integration_uri      = each.value
  timeout_milliseconds = 29000

  request_parameters = {
    "overwrite:header.x-request-id" = "$context.requestId"
  }
}

resource "aws_apigatewayv2_route" "video_api" {
  for_each = {
    raiz  = "ANY /videos"
    proxy = "ANY /videos/{proxy+}"
  }
  api_id             = aws_apigatewayv2_api.gateway.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.video_api[each.key].id}"
  authorization_type = "CUSTOM"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt.id
}

resource "aws_cloudwatch_log_group" "gateway" {
  #checkov:skip=CKV_AWS_158:Access logs sem corpo nem cabeçalho de autorização; CMK fora do alcance da LabRole.
  #checkov:skip=CKV_AWS_338:Retenção curta de propósito no Academy; ajustável por log_retention_days.
  name              = "/aws/apigateway/${local.name}"
  retention_in_days = var.log_retention_days
}

resource "aws_apigatewayv2_stage" "padrao" {
  api_id      = aws_apigatewayv2_api.gateway.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit   = var.throttling_burst_limit
    throttling_rate_limit    = var.throttling_rate_limit
    detailed_metrics_enabled = true
  }

  # Limite bem menor nas rotas de autenticação: freia força bruta antes da Lambda.
  dynamic "route_settings" {
    for_each = aws_apigatewayv2_route.auth
    content {
      route_key              = route_settings.value.route_key
      throttling_burst_limit = var.auth_throttling_burst_limit
      throttling_rate_limit  = var.auth_throttling_rate_limit
    }
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.gateway.arn
    format = jsonencode({
      requestId         = "$context.requestId"
      ip                = "$context.identity.sourceIp"
      requestTime       = "$context.requestTime"
      routeKey          = "$context.routeKey"
      status            = "$context.status"
      latenciaMs        = "$context.responseLatency"
      erroAutorizador   = "$context.authorizer.error"
      usuarioId         = "$context.authorizer.sub"
      integrationError  = "$context.integration.error"
      integrationStatus = "$context.integration.status"
    })
  }
}

# O front e os outros repositórios leem a URL do gateway daqui.
resource "aws_ssm_parameter" "gateway_url" {
  #checkov:skip=CKV2_AWS_34:É uma URL pública, não um segredo.
  name        = "${local.ssm_prefix}/gateway/url"
  description = "URL pública do API Gateway do FIAP X"
  type        = "String"
  value       = trimsuffix(aws_apigatewayv2_stage.padrao.invoke_url, "/")
}
