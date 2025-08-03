import { handler } from '../handler.mjs';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Mock AWS SDK
jest.mock('@aws-sdk/lib-dynamodb');
jest.mock('@aws-sdk/client-s3');
jest.mock('@aws-sdk/s3-request-presigner');

describe('Uploader Lambda', () => {
  let mockDdbPut;
  let mockSignedUrl;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();

    // Mock DynamoDB put
    mockDdbPut = jest.fn().mockResolvedValue({});
    DynamoDBDocument.from.mockReturnValue({
      put: mockDdbPut
    });

    // Mock S3 getSignedUrl
    mockSignedUrl = 'https://mock-signed-url.example.com';
    getSignedUrl.mockResolvedValue(mockSignedUrl);
  });

  it('should generate a presigned URL and save metadata', async () => {
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        fileName: 'test-video.mp4'
      })
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.uploadUrl).toBe(mockSignedUrl);
    expect(body.videoKey).toContain('test-user/');
    expect(body.expiresIn).toBe(300);
    
    // Verify DynamoDB put was called with correct parameters
    expect(mockDdbPut).toHaveBeenCalledWith({
      TableName: expect.any(String),
      Item: {
        userId: 'test-user',
        videoId: expect.any(String),
        status: 'PENDING',
        createdAt: expect.any(String),
        fileName: 'test-video.mp4',
        fileType: 'video/mp4',
        fileSize: 0,
        lastModified: expect.any(String)
      }
    });
  });

  it('should return 400 for missing userId or fileName', async () => {
    // Test missing userId
    let event = {
      body: JSON.stringify({ fileName: 'test-video.mp4' })
    };
    let response = await handler(event);
    expect(response.statusCode).toBe(400);
    
    // Test missing fileName
    event = {
      body: JSON.stringify({ userId: 'test-user' })
    };
    response = await handler(event);
    expect(response.statusCode).toBe(400);
  });

  it('should handle DynamoDB errors', async () => {
    mockDdbPut.mockRejectedValueOnce(new Error('DynamoDB Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        fileName: 'test-video.mp4'
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to generate upload URL');
  });

  it('should handle S3 presigned URL generation errors', async () => {
    getSignedUrl.mockRejectedValueOnce(new Error('S3 Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        fileName: 'test-video.mp4'
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to generate upload URL');
  });
});
