import { DynamoDBClient, GetCommand, UpdateCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import axios from 'axios';

const REGION = process.env.AWS_REGION;
const METADATA_TABLE = process.env.METADATA_TABLE;
const VIDEO_BUCKET = process.env.VIDEO_BUCKET;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
const s3 = new S3Client({ region: REGION });

export class BasePoster {
  constructor(platform) {
    this.platform = platform;
  }

  async getVideoUrl(videoKey) {
    // Generate a presigned URL for the video
    const command = new GetObjectCommand({
      Bucket: VIDEO_BUCKET,
      Key: videoKey,
    });
    return getSignedUrl(s3, command, { expiresIn: 3600 }); // 1 hour expiration
  }

  async getCredentials(userId) {
    // Get user's credentials for the platform
    const { Item } = await ddb.send(new GetCommand({
      TableName: process.env.CREDENTIALS_TABLE,
      Key: { userId, platform: this.platform }
    }));
    return Item?.credentials;
  }

  async updateStatus(userId, videoKey, status, details = {}) {
    const updateParams = {
      TableName: METADATA_TABLE,
      Key: { userId, videoId: videoKey },
      UpdateExpression: 'SET #status = :status, updatedAt = :now',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':status': status,
        ':now': new Date().toISOString(),
        ...details
      },
      ReturnValues: 'UPDATED_NEW'
    };

    // Add platform-specific status if needed
    if (status === 'POSTED' || status === 'FAILED') {
      updateParams.UpdateExpression += ', lastPostedAt = :now';
    }

    return ddb.send(new UpdateCommand(updateParams));
  }

  async handlePost(message) {
    const { userId, videoKey, caption, scheduleTime } = message;
    
    try {
      // Get user credentials for the platform
      const credentials = await this.getCredentials(userId);
      if (!credentials) {
        throw new Error(`No ${this.platform} credentials found for user ${userId}`);
      }

      // Get a presigned URL for the video
      const videoUrl = await this.getVideoUrl(videoKey);
      
      // Platform-specific posting logic will be implemented by subclasses
      const result = await this.postToPlatform(credentials, videoUrl, caption, message);
      
      // Update status to posted
      await this.updateStatus(userId, videoKey, 'POSTED', {
        ':platform': this.platform,
        ':postUrl': result.postUrl || '',
        ':postId': result.postId || ''
      });
      
      return { success: true, ...result };
    } catch (error) {
      console.error(`Error posting to ${this.platform}:`, error);
      
      // Update status to failed
      await this.updateStatus(userId, videoKey, 'FAILED', {
        ':error': error.message,
        ':stack': error.stack || ''
      });
      
      throw error; // Re-throw to trigger SQS retry if needed
    }
  }

  // This method should be implemented by each platform-specific poster
  async postToPlatform(credentials, videoUrl, caption, message) {
    throw new Error('postToPlatform must be implemented by subclass');
  }
}
