import { handler } from '../handler.mjs';
import { google } from 'googleapis';

// Mock googleapis
jest.mock('googleapis', () => {
  const mockSetCredentials = jest.fn();
  const mockVideosInsert = jest.fn().mockResolvedValue({
    data: {
      id: 'test-video-id',
      snippet: {
        title: 'Test Video',
        description: 'Test Description'
      }
    }
  });
  
  return {
    google: {
      auth: {
        OAuth2: jest.fn().mockImplementation(() => ({
          setCredentials: mockSetCredentials
        }))
      },
      youtube: jest.fn().mockImplementation(() => ({
        videos: {
          insert: mockVideosInsert
        }
      }))
    }
  };
});

// Mock BasePoster
jest.mock('../basePoster.js', () => {
  return {
    BasePoster: jest.fn().mockImplementation((platform) => {
      return {
        platform,
        getCredentials: jest.fn().mockResolvedValue({
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          clientId: 'test-client-id',
          clientSecret: 'test-client-secret'
        }),
        updatePostStatus: jest.fn().mockResolvedValue({}),
        getVideoStream: jest.fn().mockResolvedValue({
          data: 'test-video-stream',
          headers: {
            'content-type': 'video/mp4',
            'content-length': '1234567'
          }
        })
      };
    })
  };
});

describe('YouTube Poster Lambda', () => {
  let mockVideosInsert;
  let mockSetCredentials;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();
    
    // Get mock functions
    mockVideosInsert = google.youtube().videos.insert;
    mockSetCredentials = google.auth.OAuth2().setCredentials;
  });

  it('should successfully post a video to YouTube', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'youtube',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test YouTube video',
          title: 'Test Video Title',
          description: 'Test Video Description',
          tags: ['test', 'video'],
          privacyStatus: 'private'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    
    // Verify OAuth2 client was set up correctly
    expect(google.auth.OAuth2).toHaveBeenCalledWith(
      'test-client-id',
      'test-client-secret',
      'postmessage'
    );
    
    // Verify credentials were set
    expect(mockSetCredentials).toHaveBeenCalledWith({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token'
    });
    
    // Verify video was inserted with correct parameters
    expect(mockVideosInsert).toHaveBeenCalledWith({
      part: 'snippet,status',
      requestBody: {
        snippet: {
          title: 'Test Video Title',
          description: 'Test Video Description',
          tags: ['test', 'video'],
          categoryId: '22' // Default category
        },
        status: {
          privacyStatus: 'private',
          selfDeclaredMadeForKids: false
        }
      },
      media: {
        body: 'test-video-stream',
        mimeType: 'video/mp4'
      }
    }, expect.any(Object));
  });

  it('should handle YouTube API errors', async () => {
    // Mock a failed YouTube API response
    mockVideosInsert.mockRejectedValueOnce(new Error('YouTube API Error'));
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'youtube',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          title: 'Test Video',
          description: 'This will fail'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toContain('YouTube API Error');
  });

  it('should skip non-YouTube platform messages', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'facebook', // Not YouTube
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          title: 'This should be skipped'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    expect(mockVideosInsert).not.toHaveBeenCalled();
  });

  it('should handle missing required fields', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'youtube',
          // Missing videoKey and userId
          title: 'Incomplete Video'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toBeDefined();
  });
});
