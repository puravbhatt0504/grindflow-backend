import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import Fastify from 'fastify';
import { uploadRoutes } from '../src/routes/upload';
import { supabaseService } from '../src/services/supabase';
import { aiWorker } from '../src/jobs/aiWorker';

// Mock data
const mockUser = {
  id: 'test-user-id',
  email: 'test@example.com'
};

const mockDocument = {
  id: 'test-document-id',
  user_id: 'test-user-id',
  file_name: 'test.pdf',
  storage_path: 'documents/test-user-id/test-file.pdf',
  content_type: 'application/pdf',
  file_size: 1024,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z'
};

const mockJob = {
  id: 'test-job-id',
  documentId: 'test-document-id',
  userId: 'test-user-id',
  status: 'processing' as const,
  progress: 50,
  createdAt: new Date(),
  startedAt: new Date(),
  completedAt: null,
  error: null
};

describe('Upload Routes', () => {
  let fastify: any;

  beforeEach(async () => {
    fastify = Fastify();
    
    // Register multipart support
    await fastify.register(require('@fastify/multipart'), {
      limits: {
        fileSize: 50 * 1024 * 1024
      }
    });

    // Register upload routes
    await fastify.register(uploadRoutes, { prefix: '/api/upload' });

    // Reset all mocks
    jest.clearAllMocks();

    // Setup default mock implementations
    (supabaseService.verifyJWT as jest.Mock).mockResolvedValue(mockUser);
    (supabaseService.uploadFile as jest.Mock).mockResolvedValue({ path: 'test-path' });
    (supabaseService.createDocument as jest.Mock).mockResolvedValue(mockDocument);
    (supabaseService.createDocumentMetadata as jest.Mock).mockResolvedValue({});
    (aiWorker.createJob as jest.Mock).mockResolvedValue('test-job-id');
  });

  afterEach(async () => {
    await fastify.close();
  });

  describe('POST /api/upload', () => {
    it('should upload a document successfully', async () => {
      const response = await fastify.inject({
        method: 'POST',
        url: '/api/upload',
        headers: {
          'authorization': 'Bearer test-token',
          'content-type': 'multipart/form-data'
        },
        payload: {
          file: {
            fieldname: 'file',
            filename: 'test.pdf',
            mimetype: 'application/pdf',
            file: Buffer.from('test file content'),
            size: 1024
          }
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toMatchObject({
        document_id: 'test-document-id',
        status: 'processing',
        job_id: 'test-job-id',
        message: 'Document uploaded successfully. AI processing started.'
      });

      expect(supabaseService.verifyJWT).toHaveBeenCalledWith('test-token');
      expect(supabaseService.uploadFile).toHaveBeenCalled();
      expect(supabaseService.createDocument).toHaveBeenCalled();
      expect(supabaseService.createDocumentMetadata).toHaveBeenCalled();
      expect(aiWorker.createJob).toHaveBeenCalledWith('test-document-id', 'test-user-id');
    });

    it('should reject file without authorization header', async () => {
      const response = await fastify.inject({
        method: 'POST',
        url: '/api/upload',
        payload: {
          file: {
            fieldname: 'file',
            filename: 'test.pdf',
            mimetype: 'application/pdf',
            file: Buffer.from('test file content'),
            size: 1024
          }
        }
      });

      expect(response.statusCode).toBe(401);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Unauthorized');
    });

    it('should reject file that is too large', async () => {
      const response = await fastify.inject({
        method: 'POST',
        url: '/api/upload',
        headers: {
          'authorization': 'Bearer test-token'
        },
        payload: {
          file: {
            fieldname: 'file',
            filename: 'large.pdf',
            mimetype: 'application/pdf',
            file: Buffer.alloc(60 * 1024 * 1024), // 60MB
            size: 60 * 1024 * 1024
          }
        }
      });

      expect(response.statusCode).toBe(413);
    });

    it('should reject unsupported file type', async () => {
      const response = await fastify.inject({
        method: 'POST',
        url: '/api/upload',
        headers: {
          'authorization': 'Bearer test-token'
        },
        payload: {
          file: {
            fieldname: 'file',
            filename: 'test.exe',
            mimetype: 'application/x-executable',
            file: Buffer.from('test file content'),
            size: 1024
          }
        }
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Bad Request');
      expect(body.message).toContain('File type not supported');
    });

    it('should handle upload errors gracefully', async () => {
      (supabaseService.uploadFile as jest.Mock).mockRejectedValue(new Error('Upload failed'));

      const response = await fastify.inject({
        method: 'POST',
        url: '/api/upload',
        headers: {
          'authorization': 'Bearer test-token'
        },
        payload: {
          file: {
            fieldname: 'file',
            filename: 'test.pdf',
            mimetype: 'application/pdf',
            file: Buffer.from('test file content'),
            size: 1024
          }
        }
      });

      expect(response.statusCode).toBe(500);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Internal Server Error');
    });
  });

  describe('GET /api/upload/status/:jobId', () => {
    it('should return job status', async () => {
      (aiWorker.getJobStatus as jest.Mock).mockReturnValue(mockJob);

      const response = await fastify.inject({
        method: 'GET',
        url: '/api/upload/status/test-job-id',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toMatchObject({
        job_id: 'test-job-id',
        status: 'processing',
        progress: 50
      });
    });

    it('should return 404 for non-existent job', async () => {
      (aiWorker.getJobStatus as jest.Mock).mockReturnValue(null);

      const response = await fastify.inject({
        method: 'GET',
        url: '/api/upload/status/non-existent-job',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Not Found');
    });
  });

  describe('GET /api/upload/stats', () => {
    it('should return upload statistics', async () => {
      const mockStats = {
        totalJobs: 10,
        pendingJobs: 2,
        processingJobs: 1,
        completedJobs: 6,
        failedJobs: 1,
        isProcessing: true
      };

      (aiWorker.getStats as jest.Mock).mockReturnValue(mockStats);

      const response = await fastify.inject({
        method: 'GET',
        url: '/api/upload/stats',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toEqual(mockStats);
    });
  });

  describe('DELETE /api/upload/:documentId', () => {
    it('should delete document successfully', async () => {
      (supabaseService.getDocument as jest.Mock).mockResolvedValue(mockDocument);
      (supabaseService.deleteFile as jest.Mock).mockResolvedValue({});
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          delete: jest.fn(() => ({
            eq: jest.fn().mockResolvedValue({ error: null })
          }))
        }))
      });

      const response = await fastify.inject({
        method: 'DELETE',
        url: '/api/upload/test-document-id',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.message).toBe('Document deleted successfully');
    });

    it('should return 404 for non-existent document', async () => {
      (supabaseService.getDocument as jest.Mock).mockResolvedValue(null);

      const response = await fastify.inject({
        method: 'DELETE',
        url: '/api/upload/non-existent-document',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(404);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Not Found');
    });

    it('should return 403 for unauthorized deletion', async () => {
      const otherUserDocument = { ...mockDocument, user_id: 'other-user-id' };
      (supabaseService.getDocument as jest.Mock).mockResolvedValue(otherUserDocument);

      const response = await fastify.inject({
        method: 'DELETE',
        url: '/api/upload/test-document-id',
        headers: {
          'authorization': 'Bearer test-token'
        }
      });

      expect(response.statusCode).toBe(403);
      const body = JSON.parse(response.body);
      expect(body.error).toBe('Forbidden');
    });
  });
});
