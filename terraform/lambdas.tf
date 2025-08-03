# Uploader Lambda Function
data "archive_file" "uploader" {
  type        = "zip"
  source_dir  = "${path.module}/../services/uploader"
  output_path = "${path.module}/../dist/uploader.zip"
  
  depends_on = [
    local_file.uploader_handler,
    local_file.uploader_package
  ]
}

resource "aws_lambda_function" "uploader" {
  function_name    = "${var.app_name}-uploader"
  filename         = data.archive_file.uploader.output_path
  source_code_hash = data.archive_file.uploader.output_base64sha256
  handler          = "handler.upload"
  runtime          = "nodejs18.x"
  role             = aws_iam_role.lambda_exec.arn
  timeout          = 30
  memory_size      = 256

  environment {
    variables = {
      S3_BUCKET          = aws_s3_bucket.videos.id
      DYNAMODB_TABLE     = aws_dynamodb_table.video_metadata.name
      SQS_QUEUE_URL      = aws_sqs_queue.posting_jobs.url
      NODE_ENV           = "production"
    }
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_logs,
    aws_cloudwatch_log_group.uploader_logs
  ]
}

resource "aws_cloudwatch_log_group" "uploader_logs" {
  name              = "/aws/lambda/${var.app_name}-uploader"
  retention_in_days = 14
}

# Poster Lambda Function
data "archive_file" "poster" {
  type        = "zip"
  source_dir  = "${path.module}/../services/poster"
  output_path = "${path.module}/../dist/poster.zip"
  
  depends_on = [
    local_file.poster_handler,
    local_file.poster_package
  ]
}

resource "aws_lambda_function" "poster" {
  function_name    = "${var.app_name}-poster"
  filename         = data.archive_file.poster.output_path
  source_code_hash = data.archive_file.poster.output_base64sha256
  handler          = "handler.process"
  runtime          = "nodejs18.x"
  role             = aws_iam_role.lambda_exec.arn
  timeout          = 300  # 5 minutes
  memory_size      = 1024

  environment {
    variables = {
      S3_BUCKET          = aws_s3_bucket.videos.id
      DYNAMODB_TABLE     = aws_dynamodb_table.video_metadata.name
      NODE_ENV           = "production"
    }
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_logs,
    aws_cloudwatch_log_group.poster_logs
  ]
}

resource "aws_cloudwatch_log_group" "poster_logs" {
  name              = "/aws/lambda/${var.app_name}-poster"
  retention_in_days = 14
}

# SQS Event Source Mapping for Poster Lambda
resource "aws_lambda_event_source_mapping" "sqs_trigger" {
  event_source_arn = aws_sqs_queue.posting_jobs.arn
  function_name    = aws_lambda_function.poster.arn
  batch_size       = 1
}

# API Gateway Lambda Permission
resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.uploader.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.api.execution_arn}/*/*"
}

# Local files for Lambda functions
resource "local_file" "uploader_handler" {
  content  = <<-EOT
    const AWS = require('aws-sdk');
    const s3 = new AWS.S3();
    const dynamoDb = new AWS.DynamoDB.DocumentClient();
    const sqs = new AWS.SQS();
    
    exports.upload = async (event) => {
      // Implementation will be added by the actual handler file
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'Upload handler placeholder' }),
      };
    };
  EOT
  filename = "${path.module}/../services/uploader/handler.js"
}

resource "local_file" "uploader_package" {
  content  = <<-EOT
    {
      "name": "uploader",
      "version": "1.0.0",
      "description": "Lambda function for handling video uploads",
      "main": "handler.js",
      "dependencies": {
        "aws-sdk": "^2.1234.0"
      }
    }
  EOT
  filename = "${path.module}/../services/uploader/package.json"
}

resource "local_file" "poster_handler" {
  content  = <<-EOT
    const AWS = require('aws-sdk');
    const s3 = new AWS.S3();
    const dynamoDb = new AWS.DynamoDB.DocumentClient();
    
    exports.process = async (event) => {
      // Implementation will be added by the actual handler file
      console.log('Processing event:', JSON.stringify(event, null, 2));
      return { success: true };
    };
  EOT
  filename = "${path.module}/../services/poster/handler.js"
}

resource "local_file" "poster_package" {
  content  = <<-EOT
    {
      "name": "poster",
      "version": "1.0.0",
      "description": "Lambda function for processing video posting jobs",
      "main": "handler.js",
      "dependencies": {
        "aws-sdk": "^2.1234.0"
      }
    }
  EOT
  filename = "${path.module}/../services/poster/package.json"
}

# Create the dist directory for Lambda packages
resource "null_resource" "create_dist_dir" {
  provisioner "local-exec" {
    command = "mkdir -p ${path.module}/../dist"
  }
}

# Account Linker Lambda Function
data "archive_file" "account_linker" {
  type        = "zip"
  source_dir  = "${path.module}/../services/accountLinker"
  output_path = "${path.module}/../dist/account-linker.zip"
  
  depends_on = [
    null_resource.install_account_linker_deps,
    null_resource.build_account_linker
  ]
}

resource "aws_lambda_function" "account_linker" {
  function_name    = "${var.app_name}-account-linker"
  filename         = data.archive_file.account_linker.output_path
  source_code_hash = data.archive_file.account_linker.output_base64sha256
  handler          = "dist/handler.handler"
  runtime          = var.lambda_runtime
  role             = aws_iam_role.lambda_exec.arn
  timeout          = var.lambda_timeout
  memory_size      = var.lambda_memory_size

  environment {
    variables = {
      NODE_ENV         = var.environment
      METADATA_TABLE   = aws_dynamodb_table.video_metadata.name
      KMS_KEY_ALIAS    = aws_kms_alias.envelope_alias.arn
      AWS_NODEJS_CONNECTION_REUSE_ENABLED = "1"
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.account_linker_logs
  ]
}

resource "aws_cloudwatch_log_group" "account_linker_logs" {
  name              = "/aws/lambda/${var.app_name}-account-linker"
  retention_in_days = 14
}

# Install dependencies for account-linker
resource "null_resource" "install_account_linker_deps" {
  provisioner "local-exec" {
    command = <<EOT
      cd ${path.module}/../services/accountLinker
      npm install
    EOT
  }
  
  triggers = {
    dependencies_versions = filemd5("${path.module}/../services/accountLinker/package.json")
  }
}

# Build TypeScript code for account-linker
resource "null_resource" "build_account_linker" {
  provisioner "local-exec" {
    command = <<EOT
      cd ${path.module}/../services/accountLinker
      npx tsc
    EOT
  }
  
  depends_on = [null_resource.install_account_linker_deps]
  
  triggers = {
    source_code = filemd5("${path.module}/../services/accountLinker/handler.ts")
  }
}

# API Gateway for account-linker
resource "aws_api_gateway_resource" "account" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_rest_api.api.root_resource_id
  path_part   = "account"
}

resource "aws_api_gateway_resource" "link" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.account.id
  path_part   = "link"
}

resource "aws_api_gateway_method" "link_account_post" {
  rest_api_id   = aws_api_gateway_rest_api.api.id
  resource_id   = aws_api_gateway_resource.link.id
  http_method   = "POST"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "link_account_lambda" {
  rest_api_id             = aws_api_gateway_rest_api.api.id
  resource_id             = aws_api_gateway_resource.link.id
  http_method             = aws_api_gateway_method.link_account_post.http_method
  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = aws_lambda_function.account_linker.invoke_arn
}

resource "aws_lambda_permission" "api_gateway_account_linker" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.account_linker.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.api.execution_arn}/*/*"
}
