resource "aws_dynamodb_table" "video_metadata" {
  name         = var.metadata_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "userId"
  range_key    = "videoId"

  attribute {
    name = "userId"
    type = "S"
  }

  attribute {
    name = "videoId"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  global_secondary_index {
    name               = "status-index"
    hash_key           = "status"
    projection_type    = "ALL"
    read_capacity     = 5
    write_capacity    = 5
  }

  tags = {
    Name        = "${var.app_name}-metadata"
    Environment = "Production"
  }
}
