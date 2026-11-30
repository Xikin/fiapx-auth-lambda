terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.64"
    }
  }

  # bucket e key entram no `terraform init` (-backend-config), um state por ambiente.
  backend "s3" {
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
      Repository  = "fiapx-auth-lambda"
    }
  }
}

locals {
  name       = "${var.project}-${var.environment}"
  ssm_prefix = "/${var.project}/${var.environment}"

  # Endereço da Video API (Load Balancer do EKS): a variável, se informada; senão o
  # parâmetro que o pipeline da API publica no SSM.
  video_api_endpoint = var.video_api_endpoint != "" ? var.video_api_endpoint : data.aws_ssm_parameter.video_api_endpoint[0].insecure_value
}

# AWS Academy: a conta não deixa criar roles; as funções usam a LabRole existente.
data "aws_iam_role" "lab" {
  name = var.lab_role_name
}

data "aws_ssm_parameter" "video_api_endpoint" {
  count = var.video_api_endpoint == "" ? 1 : 0
  name  = "${local.ssm_prefix}/video-api/endpoint"
}
