import { handler } from '../handler.mjs';
import { KMSClient } from '@aws-sdk/client-kms';
import { DynamoDBDocument } from '@aws-sdk/lib-dynamodb';

// Mock AWS SDK
jest.mock('@aws-sdk/client-kms');
jest.mock('@aws-sdk/lib-dynamodb');

// Mock the AWS Encryption SDK
jest.mock('@aws-crypto/client-node', () => ({
  encrypt: jest.fn().mockImplementation(() => ({
    result: 'mock-encrypted-token'
  }))
}));

describe('Account Linker Lambda', () => {
  let mockSend;
  let mockDdbPut;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();

    // Mock KMS generateDataKey
    mockSend = jest.fn().mockResolvedValue({
      CiphertextBlob: Buffer.from('mock-ciphertext'),
      Plaintext: Buffer.from('mock-plaintext-key')
    });
    KMSClient.mockImplementation(() => ({
      send: mockSend
    }));

    // Mock DynamoDB put
    mockDdbPut = jest.fn().mockResolvedValue({});
    DynamoDBDocument.from.mockReturnValue({
      put: mockDdbPut
    });
  });

  it('should successfully link an account', async () => {
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        platform: 'test-platform',
        accessToken: 'test-token',
        refreshToken: 'test-refresh-token',
        expiresIn: 3600
      })
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.userId).toBe('test-user');
    expect(body.platform).toBe('test-platform');
    
    // Verify KMS was called
    expect(mockSend).toHaveBeenCalledTimes(1);
    
    // Verify DynamoDB put was called with correct parameters
    expect(mockDdbPut).toHaveBeenCalledWith({
      TableName: expect.any(String),
      Item: {
        userId: 'test-user',
        platform: 'test-platform',
        encryptedDataKey: expect.any(String),
        encryptedToken: 'mock-encrypted-token',
        createdAt: expect.any(String),
        updatedAt: expect.any(String)
      }
    });
  });

  it('should return 400 for invalid request body', async () => {
    const event = { body: null };
    const response = await handler(event);
    
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Request body is required');
  });

  it('should handle KMS errors', async () => {
    mockSend.mockRejectedValueOnce(new Error('KMS Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        platform: 'test-platform',
        accessToken: 'test-token'
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process account linking');
  });

  it('should handle DynamoDB errors', async () => {
    mockDdbPut.mockRejectedValueOnce(new Error('DynamoDB Error'));
    
    const event = {
      body: JSON.stringify({
        userId: 'test-user',
        platform: 'test-platform',
        accessToken: 'test-token'
      })
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to store account data');
  });
});
