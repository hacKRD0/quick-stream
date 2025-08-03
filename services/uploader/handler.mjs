import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Environment variables
const REGION = process.env.AWS_REGION;
const TABLE = process.env.METADATA_TABLE;
const BUCKET = process.env.VIDEO_BUCKET;

// Initialize AWS clients
const ddb = DynamoDBDocument.from(new DynamoDBClient({ region: REGION }));
const s3 = new S3Client({ region: REGION });

// Main Lambda handler
export const upload = async (event) => {
  console.log('Upload event:', JSON.stringify(event, null, 2));
  
  try {
    const { userId, fileName } = JSON.parse(event.body);
    if (!userId || !fileName) {
      return {
        statusCode: 400,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Credentials': true
        },
        body: JSON.stringify({ error: 'Missing userId or fileName' })
      };
    }

    const videoKey = `${userId}/${Date.now()}_${fileName}`;

    // 1) Record metadata in DynamoDB
    await ddb.put({
      TableName: TABLE,
      Item: {
        userId,
        videoId: videoKey,
        status: "PENDING",
        createdAt: new Date().toISOString(),
        fileName,
        fileType: "video/mp4",
        fileSize: 0,
        lastModified: new Date().toISOString()
      }
    });

    // 2) Generate presigned URL
    const cmd = new PutObjectCommand({
      Bucket: BUCKET,
      Key: videoKey,
      ContentType: "video/mp4",
      Metadata: {
        'uploaded-by': userId,
        'original-filename': fileName
      }
    });
    
    const url = await getSignedUrl(s3, cmd, { expiresIn: 300 }); // 5 minutes to upload

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true
      },
      body: JSON.stringify({ 
        uploadUrl: url, 
        videoKey,
        expiresIn: 300
      })
    };
  } catch (error) {
    console.error("Error generating upload URL:", error);
    return {
      statusCode: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true
      },
      body: JSON.stringify({ 
        error: "Failed to generate upload URL",
        details: error.message 
      })
    };
  }
};

// For local testing
export const handler = upload;
