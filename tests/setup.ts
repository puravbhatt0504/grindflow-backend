// Jest test setup file
import { jest } from '@jest/globals';

// Mock environment variables
process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_KEY = 'test-key';
process.env.SUPABASE_STORAGE_BUCKET = 'test-bucket';
process.env.LLM_API_KEY = 'test-llm-key';
process.env.IMAGE_API_KEY = 'test-image-key';
process.env.PORT = '3001';

// Mock console methods to reduce noise in tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

// Mock Supabase client
jest.mock('../src/services/supabase', () => ({
  supabaseService: {
    getClient: jest.fn(() => ({
      auth: {
        getUser: jest.fn()
      },
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn(),
            order: jest.fn(() => ({
              limit: jest.fn()
            }))
          })),
          gte: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn()
            }))
          })),
          or: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn()
            }))
          })),
          limit: jest.fn()
        })),
        insert: jest.fn(() => ({
          select: jest.fn(() => ({
            single: jest.fn()
          }))
        })),
        update: jest.fn(() => ({
          eq: jest.fn(() => ({
            select: jest.fn(() => ({
              single: jest.fn()
            }))
          }))
        })),
        delete: jest.fn(() => ({
          eq: jest.fn()
        })),
        rpc: jest.fn()
      }),
      storage: {
        from: jest.fn(() => ({
          upload: jest.fn(),
          download: jest.fn(),
          createSignedUrl: jest.fn(),
          remove: jest.fn()
        })),
        channel: jest.fn(() => ({
          send: jest.fn()
        }))
      }
    })),
    verifyJWT: jest.fn(),
    getUserProfile: jest.fn(),
    createUserProfile: jest.fn(),
    updateUserProfile: jest.fn(),
    createDocument: jest.fn(),
    getDocument: jest.fn(),
    getUserDocuments: jest.fn(),
    createDocumentMetadata: jest.fn(),
    updateDocumentMetadata: jest.fn(),
    createQuiz: jest.fn(),
    getSharedDocuments: jest.fn(),
    uploadFile: jest.fn(),
    getSignedUrl: jest.fn(),
    deleteFile: jest.fn(),
    broadcastFeedUpdate: jest.fn(),
    getStorageBucket: jest.fn(() => 'test-bucket')
  }
}));

// Mock AI services
jest.mock('../src/services/ai', () => ({
  rateDocument: jest.fn(),
  generateFlowMap: jest.fn(),
  generateQuiz: jest.fn(),
  generateImage: jest.fn(),
  extractTextFromFile: jest.fn(),
  validateAIRating: jest.fn(),
  validateFlowMap: jest.fn(),
  validateQuiz: jest.fn()
}));

// Mock monetization service
jest.mock('../src/services/monetization', () => ({
  monetizationService: {
    calculateEarnedAmount: jest.fn(),
    recordEvent: jest.fn(),
    processDocumentInteraction: jest.fn(),
    getWalletInfo: jest.fn(),
    processPayout: jest.fn(),
    getDocumentStats: jest.fn(),
    getLeaderboard: jest.fn()
  }
}));

// Mock AI worker
jest.mock('../src/jobs/aiWorker', () => ({
  aiWorker: {
    createJob: jest.fn(),
    getJobStatus: jest.fn(),
    getStats: jest.fn(),
    cleanupOldJobs: jest.fn()
  }
}));

// Global test timeout
jest.setTimeout(10000);
