import { handler } from '../handler.mjs';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';

// Mock AWS SDK
jest.mock('@aws-sdk/client-sqs');
jest.mock('@aws-sdk/lib-dynamodb');

describe('Scheduler Lambda', () => {
  let mockSend;
  let mockDdbGet;
  let mockDdbUpdate;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();

    // Mock SQS send
    mockSend = jest.fn().mockResolvedValue({ MessageId: 'test-message-id' });
    SQSClient.mockImplementation(() => ({
      send: mockSend
    }));

    // Mock DynamoDB methods
    mockDdbGet = jest.fn().mockResolvedValue({
      Item: {
        userId: 'test-user',
        videoId: 'test-video-key',
        status: 'UPLOADED',
        fileName: 'test-video.mp4'
      }
    });

    mockDdbUpdate = jest.fn().mockResolvedValue({});

    DynamoDBDocument.from.mockReturnValue({
      get: mockDdbGet,
      update: mockDdbUpdate
    });
  });

  it('should schedule posts for multiple platforms', async () => {
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        videoKey: 'test-video-key',
        platforms: ['facebook', 'twitter', 'linkedin'],
        caption: 'Test caption',
        scheduleTime: '2025-08-03T12:00:00Z'
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.message).toBe('Scheduled posts successfully');
    
    // Verify SQS messages were sent for each platform
    expect(mockSend).toHaveBeenCalledTimes(3);
    
    // Verify DynamoDB was updated
    expect(mockDdbUpdate).toHaveBeenCalledWith({
      TableName: expect.any(String),
      Key: {
        userId: 'test-user',
        videoId: 'test-video-key'
      },
      UpdateExpression: 'SET #status = :status, scheduledPosts = :scheduledPosts',
      ExpressionAttributeNames: {
        '#status': 'status'
      },
      ExpressionAttributeValues: {
        ':status': 'SCHEDULED',
        ':scheduledPosts': ['facebook', 'twitter', 'linkedin']
      }
    });
  });

  it('should return 400 for invalid input', async () => {
    // Test missing userId
    let event = {
      body: JSON.stringify({
        videoKey: 'test-video-key',
        platforms: ['facebook']
      })
    };
    let response = await handler(event);
    expect(response.statusCode).toBe(400);
    
    // Test missing videoKey
    event = {
      body: JSON.stringify({
        userId: 'test-user',
        platforms: ['facebook']
      })
    };
    response = await handler(event);
    expect(response.statusCode).toBe(400);
    
    // Test invalid platforms
    event = {
      body: JSON.stringify({
        userId: 'test-user',
        videoKey: 'test-video-key',
        platforms: []
      })
    };
    response = await handler(event);
    expect(response.statusCode).toBe(400);
  });

  it('should handle video not found in DynamoDB', async () => {
    mockDdbGet.mockResolvedValueOnce({});
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        videoKey: 'nonexistent-video',
        platforms: ['facebook']
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Video not found');
  });

  it('should handle SQS errors', async () => {
    mockSend.mockRejectedValueOnce(new Error('SQS Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        videoKey: 'test-video-key',
        platforms: ['facebook']
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to schedule posts');
  });

  it('should handle DynamoDB errors', async () => {
    mockDdbGet.mockRejectedValueOnce(new Error('DynamoDB Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        videoKey: 'test-video-key',
        platforms: ['facebook']
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to schedule posts');
  });
});
