import { handler } from '../handler.mjs';
import axios from 'axios';

// Mock axios
jest.mock('axios');

// Mock BasePoster
jest.mock('../basePoster.js', () => {
  return {
    BasePoster: jest.fn().mockImplementation((platform) => {
      return {
        platform,
        getCredentials: jest.fn().mockResolvedValue({
          pageId: 'test-page-id',
          accessToken: 'test-access-token'
        }),
        updatePostStatus: jest.fn().mockResolvedValue({})
      };
    })
  };
});

describe('Facebook Poster Lambda', () => {
  let mockPost;
  let mockBasePoster;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();
    
    // Mock axios post response
    mockPost = jest.fn();
    axios.post = mockPost;
    
    // Mock successful Facebook API response
    mockPost.mockResolvedValue({
      data: {
        id: 'test-video-id',
        success: true
      }
    });
  });

  it('should successfully post a video to Facebook', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'facebook',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test Facebook post',
          originalFileName: 'test-video.mp4'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    
    // Verify axios was called with correct parameters
    expect(mockPost).toHaveBeenCalledWith(
      'https://graph-video.facebook.com/v18.0/test-page-id/videos',
      expect.any(URLSearchParams),
      expect.any(Object)
    );
    
    // Verify the URLSearchParams contains the expected data
    const searchParams = mockPost.mock.calls[0][1];
    expect(searchParams.get('access_token')).toBe('test-access-token');
    expect(searchParams.get('description')).toBe('Test Facebook post');
    expect(searchParams.get('title')).toBe('test-video.mp4');
  });

  it('should handle multiple records in the event', async () => {
    const event = {
      Records: [
        {
          messageId: 'test-message-1',
          body: JSON.stringify({
            platform: 'facebook',
            videoKey: 'test/video1.mp4',
            userId: 'test-user',
            caption: 'First video'
          })
        },
        {
          messageId: 'test-message-2',
          body: JSON.stringify({
            platform: 'facebook',
            videoKey: 'test/video2.mp4',
            userId: 'test-user',
            caption: 'Second video'
          })
        }
      ]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  it('should handle Facebook API errors', async () => {
    // Mock a failed Facebook API response
    mockPost.mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          error: {
            message: 'Invalid access token',
            type: 'OAuthException',
            code: 190,
            error_subcode: 1234567
          }
        }
      }
    });

    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'facebook',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test post with error'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords).toHaveLength(1);
    expect(body.failedRecords[0].messageId).toBe('test-message-id');
  });

  it('should skip non-Facebook platform messages', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'twitter', // Not Facebook
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'This should be skipped'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('should handle invalid message body', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: 'invalid-json'
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
  });
});
