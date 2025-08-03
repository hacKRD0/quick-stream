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
          userId: 'test-user-id',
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

describe('LinkedIn Poster Lambda', () => {
  let mockPost;
  let mockGet;
  let mockPut;

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();
    
    // Mock axios methods
    mockPost = jest.fn();
    mockGet = jest.fn();
    mockPut = jest.fn();
    
    axios.post = mockPost;
    axios.get = mockGet;
    axios.put = mockPut;
    
    // Mock successful LinkedIn API responses
    mockPost.mockResolvedValueOnce({
      data: {
        value: {
          uploadMechanism: {
            'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest': {
              uploadUrl: 'https://example.com/upload',
              headers: {
                'Authorization': 'Bearer test-access-token'
              }
            }
          },
          asset: 'urn:li:video:12345',
          mediaArtifact: 'urn:li:digitalmediaMediaArtifact:12345'
        }
      }
    });
    
    // Mock successful upload response
    mockPut.mockResolvedValue({ status: 201 });
    
    // Mock successful post creation
    mockPost.mockResolvedValueOnce({
      data: {
        id: 'test-post-id',
        activity: 'urn:li:activity:12345'
      }
    });
  });

  it('should successfully post a video to LinkedIn', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'linkedin',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test LinkedIn post',
          title: 'Test Video Title',
          description: 'Test Video Description',
          visibility: 'PUBLIC'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(200);
    
    // Verify register upload was called
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.linkedin.com/v2/assets?action=registerUpload',
      expect.any(Object),
      expect.objectContaining({
        headers: expect.objectContaining({
          'Authorization': 'Bearer test-access-token',
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0'
        })
      })
    );
    
    // Verify video was uploaded
    expect(mockPut).toHaveBeenCalledWith(
      'https://example.com/upload',
      'test-video-stream',
      expect.any(Object)
    );
    
    // Verify post was created
    expect(mockPost).toHaveBeenCalledWith(
      'https://api.linkedin.com/v2/ugcPosts',
      expect.objectContaining({
        author: 'urn:li:person:test-user-id',
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': expect.any(Object)
        },
        visibility: {
          'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC'
        }
      }),
      expect.any(Object)
    );
  });

  it('should handle LinkedIn API errors during registration', async () => {
    // Mock a failed registration response
    mockPost.mockReset().mockRejectedValueOnce({
      response: {
        status: 401,
        data: {
          message: 'Invalid access token',
          status: 401
        }
      }
    });
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'linkedin',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'This will fail',
          visibility: 'PUBLIC'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toContain('Failed to register upload with LinkedIn');
  });

  it('should handle upload errors', async () => {
    // Mock a failed upload response
    mockPut.mockRejectedValueOnce(new Error('Upload failed'));
    
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'linkedin',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'This upload will fail',
          visibility: 'PUBLIC'
        })
      }]
    };

    const response = await handler(event);
    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('Failed to process some records');
    expect(body.failedRecords[0].error).toContain('Failed to upload video to LinkedIn');
  });

  it('should skip non-LinkedIn platform messages', async () => {
    const event = {
      Records: [{
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'facebook', // Not LinkedIn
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
