import { BasePoster } from '../basePoster.js';
import axios from 'axios';

// Instagram Poster implementation

class InstagramPoster extends BasePoster {
  constructor() {
    super('instagram');
  }

  async postToPlatform(credentials, videoUrl, caption, message) {
    const { accessToken, userId } = credentials;
    
    // Step 1: Create a container for the video
    const containerResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${userId}/media`,
      {
        media_type: 'REELS',
        video_url: videoUrl,
        caption: caption || '',
        share_to_feed: true
      },
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        }
      }
    );

    const { id: containerId } = containerResponse.data;
    
    // Step 2: Publish the container
    const publishResponse = await axios.post(
      `https://graph.facebook.com/v18.0/${userId}/media_publish`,
      {
        creation_id: containerId
      },
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        }
      }
    );

    const mediaId = publishResponse.data.id;
    
    return {
      success: true,
      postId: mediaId,
      postUrl: `https://www.instagram.com/p/${mediaId}/`,
      platform: 'instagram'
    };
  }
}

// Initialize the Instagram poster
const poster = new InstagramPoster();

/**
 * Main Lambda handler for processing Instagram posts from SQS
 */
export const handler = async (event) => {
  console.log('Instagram poster event:', JSON.stringify(event, null, 2));
  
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
        
        // Only process if this is an Instagram post
        if (message.platform !== 'instagram') {
          console.log(`Skipping non-Instagram post for video: ${message.videoKey}`);
          results.skipped++;
          continue;
        }
        
        console.log('Processing Instagram post for video:', message.videoKey);
        await poster.handlePost(message);
        console.log(`Successfully processed Instagram post for video: ${message.videoKey}`);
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
        message: 'Instagram post processing complete',
        ...results
      })
    };
  } catch (error) {
    console.error('Fatal error in Instagram poster:', error);
    
    // Return error response with details
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Failed to process Instagram posts',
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
          platform: 'instagram',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test Instagram post',
          // Add other required fields for testing
        })
      }
    ]
  };
  
  handler(testEvent)
    .then(console.log)
    .catch(console.error);
}
