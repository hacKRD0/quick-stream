import { BasePoster } from '../basePoster.js';
import axios from 'axios';

// Facebook Poster implementation

class FacebookPoster extends BasePoster {
  constructor() {
    super('facebook');
  }

  async postToPlatform(credentials, videoUrl, caption, message) {
    const { pageId, accessToken } = credentials;
    
    // Step 1: Create a container for the video
    const containerResponse = await axios.post(
      `https://graph-video.facebook.com/v18.0/${pageId}/videos`,
      new URLSearchParams({
        access_token: accessToken,
        file_url: videoUrl,
        description: caption || '',
        title: message.originalFileName || 'Video',
        published: 'true'
      })
    );

    const { id: videoId } = containerResponse.data;
    
    // Facebook returns the video ID immediately, but processing might take some time
    return {
      success: true,
      postId: videoId,
      postUrl: `https://www.facebook.com/${pageId}/videos/${videoId}`,
      platform: 'facebook'
    };
  }
}

// Initialize the Facebook poster
const poster = new FacebookPoster();

/**
 * Main Lambda handler for processing Facebook posts from SQS
 */
export const handler = async (event) => {
  console.log('Facebook poster event:', JSON.stringify(event, null, 2));
  
  try {
    // Process each record from the SQS event
    for (const record of event.Records) {
      try {
        const message = JSON.parse(record.body);
        console.log('Processing Facebook post for video:', message.videoKey);
        
        await poster.handlePost(message);
        console.log(`Successfully processed Facebook post for video: ${message.videoKey}`);
      } catch (error) {
        console.error(`Error processing record ${record.messageId}:`, error);
        // Continue processing other records even if one fails
        continue;
      }
    }
    
    return { 
      statusCode: 200, 
      body: JSON.stringify({ 
        message: 'Successfully processed Facebook posts',
        processedCount: event.Records.length
      })
    };
  } catch (error) {
    console.error('Fatal error in Facebook poster:', error);
    
    // Return error response with details
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Failed to process Facebook posts',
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
        body: JSON.stringify({
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test post',
          // Add other required fields for testing
        })
      }
    ]
  };
  
  handler(testEvent)
    .then(console.log)
    .catch(console.error);
}
