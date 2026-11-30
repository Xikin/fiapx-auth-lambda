output "api_gateway_url" {
  description = "URL base do FIAP X: é este endereço que vai no README, no Postman e no vídeo"
  value       = aws_apigatewayv2_stage.padrao.invoke_url
}

output "tabela_usuarios" {
  description = "Tabela DynamoDB dos usuários"
  value       = aws_dynamodb_table.usuarios.name
}

output "funcoes" {
  description = "Nomes das funções, para `aws logs tail` e `aws lambda invoke`"
  value       = { for k, f in aws_lambda_function.funcao : k => f.function_name }
}

output "exemplo_curl" {
  description = "Cadastro e login prontos para a demonstração"
  value       = <<-EOT
    curl -sS -X POST ${aws_apigatewayv2_stage.padrao.invoke_url}auth/cadastro \
      -H 'content-type: application/json' \
      -d '{"nome":"Ana","email":"ana@fiapx.dev","senha":"troque-esta-senha"}'
    curl -sS -X POST ${aws_apigatewayv2_stage.padrao.invoke_url}auth/login \
      -H 'content-type: application/json' \
      -d '{"email":"ana@fiapx.dev","senha":"troque-esta-senha"}'
  EOT
}
