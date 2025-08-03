variable "aws_region" {
  description = "AWS region to deploy resources"
  type        = string
  default     = "us-west-2"
}

variable "video_bucket_name" {
  description = "Name of the S3 bucket for video storage"
  type        = string
}

variable "metadata_table_name" {
  description = "Name of the DynamoDB table for video metadata"
  type        = string
  default     = "VideoMetadata"
}

variable "app_name" {
  description = "Application name used for resource naming"
  type        = string
  default     = "quick-stream"
}

variable "environment" {
  description = "Environment (e.g., dev, staging, prod)"
  type        = string
  default     = "dev"
}

variable "kms_key_deletion_window_in_days" {
  description = "Duration in days after which the key is deleted after destruction of the resource"
  type        = number
  default     = 30
}

variable "lambda_runtime" {
  description = "Lambda function runtime"
  type        = string
  default     = "nodejs22.x"
}

variable "lambda_memory_size" {
  description = "Memory size in MB for Lambda functions"
  type        = number
  default     = 2048
}

variable "lambda_timeout" {
  description = "Timeout in seconds for Lambda functions"
  type        = number
  default     = 3600
}
