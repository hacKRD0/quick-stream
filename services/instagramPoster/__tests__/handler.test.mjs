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
          accessToken: 'test-access-token',
          userId: 'test-user-id'
        }),
        updatePostStatus: jest.fn().mockResolvedValue({}),
        getVideoUrl: jest.fn().mockResolvedValue('https://example.com/video.mp4')
      };
    })
  };
});

describe('Instagram Poster Lambda', () => {
  let mockPost;
  let mockGet;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();
    
    // Mock axios methods
    mockPost = jest.fn();
    mockGet = jest.fn();
    
    axios.post = mockPost;
    axios.get = mockGet;
    
    // Mock successful Instagram API responses
    mockPost.mockResolvedValueOnce({
      data: {
        id: 'test-container-id',
        status_code: 'OK'
      }
    });
    
    mockGet.mockResolvedValueOnce({
      data: {
        id: 'test-media-id',
        status_code: 'FINISHED',
        status: 'PUBLISHED',
        permalink: 'https://instagram.com/p/test-permalink'
      }
    });
  });

  it('should successfully post a video to Instagram', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'instagram',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test Instagram post',
          originalFileName: 'test-video.mp4'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    
    // Verify container creation
    expect(mockPost).toHaveBeenCalledWith(
      'https://graph.facebook.com/v18.0/test-user-id/media',
      {
        media_type: 'REELS',
        video_url: 'https://example.com/video.mp4',
        caption: 'Test Instagram post',
        share_to_feed: true
      },
      {
        headers: {
          'Authorization': 'Bearer test-access-token',
          'Content-Type': 'application/json'
        }
      }
    );
    
    // Verify status check
    expect(mockGet).toHaveBeenCalledWith(
      'https://graph.facebook.com/v18.0/test-container-id',
      {
        params: {
          access_token: 'test-access-token',
          fields: 'status,status_code,id,permalink'
        }
      }
    );
  });

  it('should handle Instagram API errors during container creation', async () => {
    // Mock a failed container creation
    mockPost.mockReset().mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          error: {
            message: 'Invalid parameter',
            type: 'OAuthException',
            code: 100,
            error_subcode: 2207026
          }
        }
      }
    });
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'instagram',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'This will fail'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toContain('Failed to create Instagram media container');
  });

  it('should handle media processing status checks', async () => {
    // Mock in-progress status
    mockGet.mockReset()
      .mockResolvedValueOnce({
        data: {
          id: 'test-media-id',
          status_code: 'IN_PROGRESS',
          status: 'PROCESSING'
        }
      })
      .mockResolvedValueOnce({
        data: {
          id: 'test-media-id',
          status_code: 'FINISHED',
          status: 'PUBLISHED',
          permalink: 'https://instagram.com/p/test-permalink'
        }
      });
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'instagram',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test processing status'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    
    // Should check status twice (once for in-progress, once for finished)
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('should handle media processing failures', async () => {
    // Mock failed status
    mockGet.mockReset().mockResolvedValueOnce({
      data: {
        id: 'test-media-id',
        status_code: 'ERROR',
        status: 'FAILED',
        error: {
          message: 'Media processing failed'
        }
      }
    });
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'instagram',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'This will fail processing'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toContain('Media processing failed');
  });

  it('should skip non-Instagram platform messages', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'facebook', // Not Instagram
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
});
