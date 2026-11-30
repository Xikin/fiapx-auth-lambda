variable "region" {
  description = "Região AWS, a mesma das stacks de rede, banco e cluster"
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Prefixo do nome de todos os recursos"
  type        = string
  default     = "fiapx"
}

variable "environment" {
  description = "Ambiente lógico (homolog ou prod)"
  type        = string
  default     = "prod"

  validation {
    condition     = contains(["homolog", "prod"], var.environment)
    error_message = "environment deve ser 'homolog' ou 'prod'."
  }
}

variable "lab_role_name" {
  description = "Role de execução que já existe na conta do AWS Academy"
  type        = string
  default     = "LabRole"
}

variable "lambda_zip_path" {
  description = "Pacote gerado por `npm run build`"
  type        = string
  default     = "../dist/lambda.zip"
}

variable "jwt_secret" {
  description = <<-EOT
    Segredo HS256 dos tokens. Precisa ser IDÊNTICO ao JWT_SECRET da Video API: com
    valores diferentes, o login funciona e toda chamada à API volta 401.
    Vem de TF_VAR_jwt_secret no pipeline, nunca de arquivo versionado.
  EOT
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.jwt_secret) >= 32
    error_message = "jwt_secret deve ter pelo menos 32 caracteres."
  }
}

variable "jwt_validade_segundos" {
  description = "Validade do token. A Video API recusa acima de 24 h."
  type        = number
  default     = 3600

  validation {
    condition     = var.jwt_validade_segundos >= 60 && var.jwt_validade_segundos <= 86400
    error_message = "Use entre 60 e 86400 segundos."
  }
}

variable "bcrypt_custo" {
  description = "Custo do bcrypt. Cada ponto a mais dobra o tempo do login (12 leva cerca de 0,5 s com 1 GB)."
  type        = number
  default     = 12
}

variable "login_maximo_falhas" {
  description = "Senhas erradas seguidas até bloquear o login da conta"
  type        = number
  default     = 5
}

variable "login_bloqueio_segundos" {
  description = "Tempo de bloqueio do login depois das falhas"
  type        = number
  default     = 900
}

variable "lambda_memoria_mb" {
  description = <<-EOT
    Memória da função de cadastro e login. Na Lambda a CPU acompanha a memória, e o
    bcrypt é só CPU: com 1 GB o login leva cerca de metade do tempo que leva com 512 MB.
  EOT
  type        = number
  default     = 1024
}

variable "lambda_timeout_s" {
  description = "Timeout das funções"
  type        = number
  default     = 10
}

variable "lambda_reserved_concurrency" {
  description = <<-EOT
    Teto de execuções simultâneas do login. Freia uma força bruta e limita o custo
    dela. Use -1 para não reservar (contas com cota baixa de concorrência recusam a reserva).
  EOT
  type        = number
  default     = 10

  validation {
    condition     = var.lambda_reserved_concurrency == -1 || var.lambda_reserved_concurrency >= 1
    error_message = "Use -1 (sem reserva) ou um valor maior ou igual a 1."
  }
}

variable "autorizador_cache_segundos" {
  description = <<-EOT
    Quanto tempo o API Gateway guarda a resposta do autorizador para o mesmo token.
    Um token vencido pode ser aceito por até este tempo; a Video API confere de novo.
  EOT
  type        = number
  default     = 60
}

variable "video_api_endpoint" {
  description = "Host (e porta) do Load Balancer da Video API. Vazio: lê de /<project>/<env>/video-api/endpoint no SSM."
  type        = string
  default     = ""
}

variable "log_retention_days" {
  description = "Retenção dos logs das funções e do gateway"
  type        = number
  default     = 14
}

variable "throttling_burst_limit" {
  description = "Rajada aceita pelo gateway nas rotas da API"
  type        = number
  default     = 50
}

variable "throttling_rate_limit" {
  description = "Requisições por segundo nas rotas da API"
  type        = number
  default     = 100
}

variable "auth_throttling_burst_limit" {
  description = "Rajada aceita em /auth/login e /auth/cadastro, bem menor que o resto"
  type        = number
  default     = 10
}

variable "auth_throttling_rate_limit" {
  description = "Requisições por segundo em /auth/login e /auth/cadastro"
  type        = number
  default     = 5
}

variable "cors_allow_origins" {
  description = "Origens aceitas pelo gateway (o front, quando houver)"
  type        = list(string)
  default     = ["http://localhost:5173"]
}
