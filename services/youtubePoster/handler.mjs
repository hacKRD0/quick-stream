import { BasePoster } from '../basePoster.js';
import axios from 'axios';
import { google } from 'googleapis';

// YouTube Poster implementation

class YouTubePoster extends BasePoster {
  constructor() {
    super('youtube');
  }

  async postToPlatform(credentials, videoUrl, caption, message) {
    const { accessToken, refreshToken, clientId, clientSecret } = credentials;
    
    // Set up OAuth2 client
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      'postmessage' // This should be configured in your Google Cloud Console
    );
    
    oauth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    // Create YouTube client
    const youtube = google.youtube({
      version: 'v3',
      auth: oauth2Client,
    });

    // Step 1: Initialize the upload
    const insertResponse = await youtube.videos.insert({
      part: 'snippet,status',
      requestBody: {
        snippet: {
          title: message.originalFileName || 'Video',
          description: caption || '',
          tags: [],
          defaultLanguage: 'en',
          defaultAudioLanguage: 'en',
        },
        status: {
          privacyStatus: 'public', // or 'private', 'unlisted'
          selfDeclaredMadeForKids: false,
        },
      },
      media: {
        body: await this.getVideoStream(videoUrl),
      },
    });

    const videoId = insertResponse.data.id;
    
    return {
      success: true,
      postId: videoId,
      postUrl: `https://youtu.be/${videoId}`,
      platform: 'youtube'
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

// Initialize the YouTube poster
const poster = new YouTubePoster();

/**
 * Main Lambda handler for processing YouTube posts from SQS
 */
export const handler = async (event) => {
  console.log('YouTube poster event:', JSON.stringify(event, null, 2));
  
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
        
        // Only process if this is a YouTube post
        if (message.platform !== 'youtube') {
          console.log(`Skipping non-YouTube post for video: ${message.videoKey}`);
          results.skipped++;
          continue;
        }
        
        console.log('Processing YouTube post for video:', message.videoKey);
        await poster.handlePost(message);
        console.log(`Successfully processed YouTube post for video: ${message.videoKey}`);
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
        message: 'YouTube post processing complete',
        ...results
      })
    };
  } catch (error) {
    console.error('Fatal error in YouTube poster:', error);
    
    // Return error response with details
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Failed to process YouTube posts',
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
          platform: 'youtube',
          videoKey: 'test/video.mp4',
          userId: 'test-user',
          caption: 'Test YouTube post',
          // Add other required fields for testing
        })
      }
    ]
  };
  
  handler(testEvent)
    .then(console.log)
    .catch(console.error);
}
