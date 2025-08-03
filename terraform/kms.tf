# KMS key for envelope encryption of user API tokens
resource "aws_kms_key" "envelope" {
  description             = "Envelope encryption key for user API tokens in MultiPost Video Hub"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  
  tags = {
    Name        = "${var.app_name}-envelope-key"
    Environment = "Production"
  }
  
  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "key-policy-${var.app_name}"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow Lambda to use the key"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "kms:CallerAccount" = data.aws_caller_identity.current.account_id
            "kms:ViaService"    = "lambda.${var.aws_region}.amazonaws.com"
          }
        }
      }
    ]
  })
}

resource "aws_kms_alias" "envelope_alias" {
  name          = "alias/${var.app_name}-envelope"
  target_key_id = aws_kms_key.envelope.key_id
}

data "aws_caller_identity" "current" {}
