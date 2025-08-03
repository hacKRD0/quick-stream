resource "aws_sqs_queue" "posting_jobs" {
  name                      = "${var.app_name}-posting-jobs"
  delay_seconds             = 0
  max_message_size          = 262144
  message_retention_seconds = 345600  # 4 days
  receive_wait_time_seconds = 10
  visibility_timeout_seconds = 300    # 5 minutes

  tags = {
    Name        = "${var.app_name}-posting-jobs"
    Environment = "Production"
  }
}

resource "aws_sqs_queue_policy" "posting_jobs" {
  queue_url = aws_sqs_queue.posting_jobs.id
  policy    = data.aws_iam_policy_document.sqs_policy.json
}

data "aws_iam_policy_document" "sqs_policy" {
  statement {
    effect  = "Allow"
    actions = ["sqs:SendMessage"]
    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }
    resources = [aws_sqs_queue.posting_jobs.arn]
  }
}
