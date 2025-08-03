import { KMSClient, GenerateDataKeyCommand } from '@aws-sdk/client-kms';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';

// Initialize AWS clients
const kms = new KMSClient({ region: process.env.AWS_REGION });
const ddb = DynamoDBDocument.from(new DynamoDBClient({ region: process.env.AWS_REGION }));

// Dynamically import AWS Crypto for encryption
const { encrypt: awsEncrypt } = await import('@aws-crypto/client-node');

export const linkAccount = async (event) => {
  console.log('Link account event:', JSON.stringify(event, null, 2));
  
  // Set CORS headers
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Credentials': true,
  };

  try {
    if (!event.body) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Request body is required' })
      };
    }

    const request = JSON.parse(event.body);
    
    // Validate required fields
    if (!request.userId || !request.platform || !request.platformUserId || !request.accessToken) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ 
          error: 'Missing required fields. Required: userId, platform, platformUserId, accessToken' 
        })
      };
    }

    // Step 1: Generate a data key from KMS
    const { CiphertextBlob, Plaintext } = await kms.send(new GenerateDataKeyCommand({
      KeyId: process.env.KMS_KEY_ALIAS,
      KeySpec: 'AES_256',
    }));

    if (!Plaintext) {
      throw new Error('Failed to generate data key');
    }

    // Step 2: Encrypt the token using the generated data key
    const tokenData = {
      accessToken: request.accessToken,
      refreshToken: request.refreshToken,
      tokenExpiry: request.tokenExpiry,
      platformUserId: request.platformUserId,
    };

    const { result } = await awsEncrypt(Plaintext, JSON.stringify(tokenData));
    const encryptedToken = result.toString('base64');
    const encryptedDataKey = CiphertextBlob?.toString('base64');

    // Step 3: Store the encrypted data in DynamoDB
    await ddb.send(new PutCommand({
      TableName: process.env.METADATA_TABLE,
      Item: {
        userId: request.userId,
        videoId: `ACCOUNT#${request.platform}`, // Using a composite key
        encryptedDataKey,
        encryptedToken,
        platform: request.platform,
        platformUserId: request.platformUserId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        message: 'Account linked successfully',
        platform: request.platform,
        platformUserId: request.platformUserId,
      }),
    };
  } catch (error) {
    console.error('Error linking account:', error);
    
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: 'Failed to link account',
        details: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};

// For local testing
export const handler = linkAccount;
