import { BasePoster } from '../basePoster.js';
import axios from 'axios';

// LinkedIn Poster implementation

class LinkedInPoster extends BasePoster {
  constructor() {
    super('linkedin');
  }

  async postToPlatform(credentials, videoUrl, caption, message) {
    const { accessToken, userId } = credentials;
    
    // Step 1: Register the upload
    const registerResponse = await axios.post(
      'https://api.linkedin.com/v2/assets?action=registerUpload',
      {
        registerUploadRequest: {
          owner: `urn:li:person:${userId}`,
          recipes: ['urn:li:digitalmediaRecipe:feedshare-video'],
          serviceRelationships: [
            {
              relationshipType: 'OWNER',
              identifier: 'urn:li:userGeneratedContent'
            }
          ],
          supportedUploadMechanism: ['SYNCHRONOUS_UPLOAD']
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'X-Restli-Protocol-Version': '2.0.0',
          'Content-Type': 'application/json',
        }
      }
    );

    const { uploadUrl, asset } = registerResponse.data.value;
    const assetUrn = asset.split(':').pop();

    // Step 2: Upload the video
    const videoStream = await this.getVideoStream(videoUrl);
    
    await axios.put(uploadUrl, videoStream, {
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      maxContentLength: 200 * 1024 * 1024, // 200MB max file size
    });

    // Step 3: Create the post with the uploaded video
    const postResponse = await axios.post(
      'https://api.linkedin.com/v2/ugcPosts',
      {
        author: `urn:li:person:${userId}`,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: {
              text: caption || ''
            },
            shareMediaCategory: 'VIDEO',
            media: [
              {
                status: 'READY',
                description: {
                  text: caption || ''
                },
                media: `urn:li:digitalmediaAsset:${assetUrn}`,
                title: {
                  text: message.originalFileName || 'Video'
                }
              }
            ]
          }
        },
        visibility: {
          'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC'
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'X-Restli-Protocol-Version': '2.0.0',
          'Content-Type': 'application/json',
        }
      }
    );

    const postId = postResponse.headers['x-restli-id'];
    
    return {
      success: true,
      postId,
      postUrl: `https://www.linkedin.com/feed/update/${postId}`,
      platform: 'linkedin'
    };
  }

  async getVideoStream(videoUrl) {
    const response = await axios({
      method: 'GET',
      url: videoUrl,
      responseType: 'stream',
    });
    return response.data;
  }
}

// Initialize the LinkedIn poster
const poster = new LinkedInPoster();

/**
 * Main Lambda handler for processing LinkedIn posts from SQS
 */
export const handler = async (event) => {
  console.log('LinkedIn poster event:', JSON.stringify(event, null, 2));
  
  try {
    const results = {
      processed: 0,
      skipped: 0,
      errors: 0,
      errorsDetails: []
    };

    // Process each record from the SQS event
    for (const record of event.Records) {
      try {
        const message = JSON.parse(record.body);
        
        // Only process if this is a LinkedIn post
        if (message.platform !== 'linkedin') {
          console.log(`Skipping non-LinkedIn post for video: ${message.videoKey}`);
          results.skipped++;
          continue;
        }
        
        console.log('Processing LinkedIn post for video:', message.videoKey);
        await poster.handlePost(message);
        console.log(`Successfully processed LinkedIn post for video: ${message.videoKey}`);
        results.processed++;
      } catch (error) {
        console.error(`Error processing record ${record.messageId}:`, error);
        results.errors++;
        results.errorsDetails.push({
          messageId: record.messageId,
          error: error.message,
          stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
        // Continue processing other records even if one fails
        continue;
      }
    }
    
    return { 
      statusCode: 200, 
      body: JSON.stringify({
        message: 'LinkedIn post processing complete',
        ...results
      })
    };
  } catch (error) {
    console.error('Fatal error in LinkedIn poster:', error);
    
    // Return error response with details
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Failed to process LinkedIn posts',
        details: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      })
    };
  }
};

// For local testing
if (process.env.NODE_ENV === 'local') {
  // Example event for local testing
  const testEvent = {
    Records: [
      {
        messageId: 'test-message-id',
        body: JSON.stringify({
          platform: 'linkedin',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test LinkedIn post',
          // Add other required fields for testing
        })
      }
    ]
  };
  
  handler(testEvent)
    .then(console.log)
    .catch(console.error);
}
