import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { supabaseService } from '../services/supabase';
import { aiWorker } from '../jobs/aiWorker';

// Request schemas
const UploadSchema = z.object({
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

// Auth middleware
async function authenticateUser(request: FastifyRequest, reply: FastifyReply) {
  try {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.status(401).send({
        error: 'Unauthorized',
        message: 'Missing or invalid authorization header'
      });
    }

    const token = authHeader.substring(7);
    const user = await supabaseService.verifyJWT(token);
    
    if (!user) {
      return reply.status(401).send({
        error: 'Unauthorized',
        message: 'Invalid token'
      });
    }

    (request as any).user = user;
  } catch (error) {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Invalid token'
    });
  }
}

// File validation
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/csv',
  'application/rtf'
];

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

function validateFile(file: any): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No file provided' };
  }

  if (file.size > MAX_FILE_SIZE) {
    return { valid: false, error: 'File size exceeds 50MB limit' };
  }

  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return { valid: false, error: 'File type not supported. Allowed types: PDF, TXT, MD, DOC, DOCX, CSV, RTF' };
  }

  return { valid: true };
}

export async function uploadRoutes(fastify: FastifyInstance) {
  // Register multipart support
  await fastify.register(require('@fastify/multipart'), {
    limits: {
      fileSize: MAX_FILE_SIZE
    }
  });

  // POST /api/upload - Upload a document
  fastify.post('/upload', {
    preHandler: authenticateUser,
    schema: {
      description: 'Upload a document for AI processing',
      tags: ['upload'],
      consumes: ['multipart/form-data'],
      response: {
        200: {
          type: 'object',
          properties: {
            document_id: { type: 'string' },
            status: { type: 'string' },
            job_id: { type: 'string' },
            message: { type: 'string' }
          }
        },
        400: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        },
        401: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        },
        413: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      
      // Get the uploaded file
      const data = await request.file();
      
      if (!data) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'No file provided'
        });
      }

      // Validate file
      const validation = validateFile(data);
      if (!validation.valid) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: validation.error
        });
      }

      // Generate unique file path
      const fileExtension = data.filename.split('.').pop() || 'bin';
      const fileId = uuidv4();
      const filePath = `documents/${user.id}/${fileId}.${fileExtension}`;

      // Convert file to buffer
      const fileBuffer = await data.toBuffer();

      // Upload to Supabase Storage
      const uploadResult = await supabaseService.uploadFile(
        filePath,
        fileBuffer,
        data.mimetype
      );

      // Create document record
      const document = await supabaseService.createDocument({
        user_id: user.id,
        file_name: data.filename,
        storage_path: filePath,
        content_type: data.mimetype,
        file_size: data.size
      });

      // Create initial metadata record
      await supabaseService.createDocumentMetadata({
        document_id: document.id,
        ai_rating: null,
        ai_critique: null,
        flow_map_text: null,
        flow_map_image_path: null,
        quiz_id: null,
        views: 0,
        flow_uses: 0,
        quiz_uses: 0,
        is_shared: false
      });

      // Create AI processing job
      const jobId = await aiWorker.createJob(document.id, user.id);

      fastify.log.info(`Document uploaded: ${document.id} by user ${user.id}`);

      return reply.send({
        document_id: document.id,
        status: 'processing',
        job_id: jobId,
        message: 'Document uploaded successfully. AI processing started.'
      });

    } catch (error) {
      fastify.log.error('Error uploading document:', error);
      
      if (error instanceof Error && error.message.includes('File size')) {
        return reply.status(413).send({
          error: 'Payload Too Large',
          message: 'File size exceeds the maximum allowed limit'
        });
      }

      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to upload document'
      });
    }
  });

  // GET /api/upload/status/:jobId - Get upload processing status
  fastify.get('/status/:jobId', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get upload processing status',
      tags: ['upload'],
      params: {
        type: 'object',
        properties: {
          jobId: { type: 'string' }
        },
        required: ['jobId']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            job_id: { type: 'string' },
            status: { type: 'string' },
            progress: { type: 'number' },
            created_at: { type: 'string' },
            started_at: { type: 'string', nullable: true },
            completed_at: { type: 'string', nullable: true },
            error: { type: 'string', nullable: true }
          }
        },
        404: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { jobId } = request.params as { jobId: string };
      
      const job = aiWorker.getJobStatus(jobId);
      if (!job) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Job not found'
        });
      }

      return reply.send({
        job_id: job.id,
        status: job.status,
        progress: job.progress,
        created_at: job.createdAt.toISOString(),
        started_at: job.startedAt?.toISOString() || null,
        completed_at: job.completedAt?.toISOString() || null,
        error: job.error || null
      });

    } catch (error) {
      fastify.log.error('Error getting job status:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get job status'
      });
    }
  });

  // GET /api/upload/stats - Get upload statistics
  fastify.get('/stats', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get upload processing statistics',
      tags: ['upload'],
      response: {
        200: {
          type: 'object',
          properties: {
            total_jobs: { type: 'number' },
            pending_jobs: { type: 'number' },
            processing_jobs: { type: 'number' },
            completed_jobs: { type: 'number' },
            failed_jobs: { type: 'number' },
            is_processing: { type: 'boolean' }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const stats = aiWorker.getStats();
      return reply.send(stats);
    } catch (error) {
      fastify.log.error('Error getting upload stats:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get upload statistics'
      });
    }
  });

  // DELETE /api/upload/:documentId - Delete uploaded document
  fastify.delete('/:documentId', {
    preHandler: authenticateUser,
    schema: {
      description: 'Delete an uploaded document',
      tags: ['upload'],
      params: {
        type: 'object',
        properties: {
          documentId: { type: 'string' }
        },
        required: ['documentId']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' }
          }
        },
        403: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        },
        404: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { documentId } = request.params as { documentId: string };

      // Get document to verify ownership
      const document = await supabaseService.getDocument(documentId);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      if (document.user_id !== user.id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only delete your own documents'
        });
      }

      // Delete from storage
      try {
        await supabaseService.deleteFile(document.storage_path);
      } catch (error) {
        fastify.log.warn(`Failed to delete file from storage: ${error}`);
      }

      // Delete from database (cascade will handle related records)
      const { error: deleteError } = await supabaseService.getClient()
        .from('documents')
        .delete()
        .eq('id', documentId);

      if (deleteError) {
        throw new Error(`Failed to delete document: ${deleteError.message}`);
      }

      fastify.log.info(`Document deleted: ${documentId} by user ${user.id}`);

      return reply.send({
        message: 'Document deleted successfully'
      });

    } catch (error) {
      fastify.log.error('Error deleting document:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to delete document'
      });
    }
  });
}
