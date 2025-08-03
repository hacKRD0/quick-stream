output "api_gateway_url" {
  description = "Base URL for API Gateway stage"
  value       = "${aws_api_gateway_stage.prod.invoke_url}${aws_api_gateway_deployment.prod.stage_name}"
}

output "video_bucket_name" {
  description = "Name of the S3 bucket for video storage"
  value       = aws_s3_bucket.videos.id
}

output "metadata_table_name" {
  description = "Name of the DynamoDB table for video metadata"
  value       = aws_dynamodb_table.video_metadata.name
}

output "account_linker_endpoint" {
  description = "Endpoint URL for linking social media accounts"
  value       = "${aws_api_gateway_stage.prod.invoke_url}${aws_api_gateway_deployment.prod.stage_name}/account/link"
}
