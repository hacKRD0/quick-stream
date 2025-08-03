import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';

// Environment variables
const REGION = process.env.AWS_REGION;
const QUEUE_URL = process.env.POSTING_QUEUE_URL;
const METADATA_TABLE = process.env.METADATA_TABLE;

// Initialize AWS clients
const sqs = new SQSClient({ region: REGION });
const ddb = DynamoDBDocument.from(new DynamoDBClient({ region: REGION }));

// Main Lambda handler
export const schedule = async (event) => {
  console.log('Scheduler event:', JSON.stringify(event, null, 2));
  
  try {
    const { userId, videoKey, platforms, caption, scheduleTime } = JSON.parse(event.body);
    
    // Input validation
    if (!userId || !videoKey || !Array.isArray(platforms) || platforms.length === 0) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true
        },
        body: JSON.stringify({ 
          error: "Invalid request. Required fields: userId, videoKey, platforms" 
        })
      };
    }

    // Verify the video exists and is in a valid state
    const { Item } = await ddb.send(new GetCommand({
      TableName: METADATA_TABLE,
      Key: { userId, videoId: videoKey }
    }));

    if (!Item) {
      return {
        statusCode: 404,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ error: "Video not found" })
      };
    }

    if (Item.status !== 'UPLOADED' && Item.status !== 'PENDING') {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify({ 
          error: `Video is in invalid state for scheduling: ${Item.status}` 
        })
      };
    }

    // Update video status to SCHEDULED
    await ddb.send(new UpdateCommand({
      TableName: METADATA_TABLE,
      Key: { userId, videoId: videoKey },
      UpdateExpression: "SET #status = :status, scheduledPlatforms = :platforms, updatedAt = :now",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: {
        ":status": "SCHEDULED",
        ":platforms": platforms,
        ":now": new Date().toISOString()
      }
    }));

    // Enqueue jobs for each platform
    const sqsPromises = platforms.map(platform => 
      sqs.send(new SendMessageCommand({
        QueueUrl: QUEUE_URL,
        MessageBody: JSON.stringify({
          userId,
          videoKey,
          platform,
          caption: caption || "",
          scheduleTime: scheduleTime || new Date().toISOString(),
          originalFileName: Item.fileName || "video.mp4"
        }),
        MessageAttributes: {
          platform: {
            DataType: "String",
            StringValue: platform
          }
        }
      }))
    );

    await Promise.all(sqsPromises);

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true
      },
      body: JSON.stringify({ 
        message: "Successfully scheduled posts",
        scheduledPlatforms: platforms
      })
    };
  } catch (error) {
    console.error('Error scheduling posts:', error);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true
      },
      body: JSON.stringify({ 
        error: 'Failed to schedule posts',
        details: error.message 
      })
    };
  }
};

// For local testing
export const handler = schedule;
