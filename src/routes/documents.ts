import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { supabaseService } from '../services/supabase';
import { monetizationService } from '../services/monetization';
import { aiWorker } from '../jobs/aiWorker';

// Request schemas
const GetDocumentSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const DownloadDocumentSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const AnalyzeDocumentSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const ToggleShareSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const GenerateFlowSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const GenerateQuizSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const RecordEventSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid document ID format')
  }),
  body: z.object({
    event: z.enum(['view', 'flow_use', 'quiz_use'])
  }),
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

// Rate limiting for analyze and generate endpoints
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 3; // 3 requests per minute

function checkRateLimit(userId: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const userLimit = rateLimitMap.get(userId);

  if (!userLimit || now > userLimit.resetTime) {
    rateLimitMap.set(userId, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return { allowed: true, remaining: RATE_LIMIT_MAX - 1 };
  }

  if (userLimit.count >= RATE_LIMIT_MAX) {
    return { allowed: false, remaining: 0 };
  }

  userLimit.count++;
  return { allowed: true, remaining: RATE_LIMIT_MAX - userLimit.count };
}

export async function documentsRoutes(fastify: FastifyInstance) {
  // GET /api/documents/:id - Get document details
  fastify.get('/:id', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get document details and metadata',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            file_name: { type: 'string' },
            content_type: { type: 'string' },
            file_size: { type: 'number' },
            created_at: { type: 'string' },
            user_id: { type: 'string' },
            metadata: {
              type: 'object',
              properties: {
                ai_rating: { type: 'number', nullable: true },
                ai_critique: { type: 'string', nullable: true },
                flow_map_text: { type: 'object', nullable: true },
                flow_map_image_path: { type: 'string', nullable: true },
                quiz_id: { type: 'string', nullable: true },
                views: { type: 'number' },
                flow_uses: { type: 'number' },
                quiz_uses: { type: 'number' },
                is_shared: { type: 'boolean' },
                created_at: { type: 'string' },
                updated_at: { type: 'string' }
              }
            },
            quiz: {
              type: 'object',
              nullable: true,
              properties: {
                id: { type: 'string' },
                questions: { type: 'object' },
                created_at: { type: 'string' }
              }
            },
            download_url: { type: 'string', nullable: true }
          }
        },
        401: {
          type: 'object',
          properties: {
            error: { type: 'string' },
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
      const { id } = request.params as { id: string };

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      // Check if user has access to this document
      const hasAccess = document.user_id === user.id || 
                       (document.documents_metadata && document.documents_metadata.is_shared);
      
      if (!hasAccess) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You do not have access to this document'
        });
      }

      // Generate download URL if user has access
      let downloadUrl = null;
      if (document.user_id === user.id) {
        try {
          const { data: signedUrl } = await supabaseService.getSignedUrl(document.storage_path);
          downloadUrl = signedUrl?.signedUrl || null;
        } catch (error) {
          fastify.log.warn(`Failed to generate download URL: ${error}`);
        }
      }

      // Record view event for monetization
      if (document.user_id !== user.id) {
        try {
          await monetizationService.processDocumentInteraction(user.id, id, 'view');
        } catch (error) {
          fastify.log.warn(`Failed to record view event: ${error}`);
        }
      }

      return reply.send({
        id: document.id,
        file_name: document.file_name,
        content_type: document.content_type,
        file_size: document.file_size,
        created_at: document.created_at,
        user_id: document.user_id,
        metadata: document.documents_metadata || null,
        quiz: document.quizzes?.[0] || null,
        download_url: downloadUrl
      });

    } catch (error) {
      fastify.log.error('Error getting document:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get document'
      });
    }
  });

  // GET /api/documents/:id/download - Get document download URL
  fastify.get('/:id/download', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get document download URL',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            download_url: { type: 'string' },
            expires_in: { type: 'number' }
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
      const { id } = request.params as { id: string };

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      // Check if user has access to this document
      const hasAccess = document.user_id === user.id || 
                       (document.documents_metadata && document.documents_metadata.is_shared);
      
      if (!hasAccess) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You do not have access to this document'
        });
      }

      // Generate download URL
      const { data: signedUrl } = await supabaseService.getSignedUrl(document.storage_path, 3600);
      if (!signedUrl) {
        return reply.status(500).send({
          error: 'Internal Server Error',
          message: 'Failed to generate download URL'
        });
      }

      return reply.send({
        download_url: signedUrl.signedUrl,
        expires_in: 3600
      });

    } catch (error) {
      fastify.log.error('Error getting download URL:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get download URL'
      });
    }
  });

  // POST /api/documents/:id/analyze - Force re-analysis of document
  fastify.post('/:id/analyze', {
    preHandler: authenticateUser,
    schema: {
      description: 'Force re-analysis of document with AI',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            job_id: { type: 'string' }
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
        },
        429: {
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
      const { id } = request.params as { id: string };

      // Check rate limit
      const rateLimit = checkRateLimit(user.id);
      if (!rateLimit.allowed) {
        return reply.status(429).send({
          error: 'Too Many Requests',
          message: 'Rate limit exceeded. Try again later.'
        });
      }

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      if (document.user_id !== user.id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only analyze your own documents'
        });
      }

      // Create new AI processing job
      const jobId = await aiWorker.createJob(id, user.id);

      return reply.send({
        message: 'Document analysis started',
        job_id: jobId
      });

    } catch (error) {
      fastify.log.error('Error starting document analysis:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to start document analysis'
      });
    }
  });

  // POST /api/documents/:id/toggle-share - Toggle document sharing
  fastify.post('/:id/toggle-share', {
    preHandler: authenticateUser,
    schema: {
      description: 'Toggle document sharing status',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            is_shared: { type: 'boolean' }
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
      const { id } = request.params as { id: string };

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      if (document.user_id !== user.id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only modify your own documents'
        });
      }

      // Toggle sharing status
      const currentStatus = document.documents_metadata?.is_shared || false;
      const newStatus = !currentStatus;

      await supabaseService.updateDocumentMetadata(id, {
        is_shared: newStatus
      });

      // Broadcast update if now shared
      if (newStatus) {
        try {
          await supabaseService.broadcastFeedUpdate(id, {
            ...document.documents_metadata,
            is_shared: newStatus
          });
        } catch (error) {
          fastify.log.warn(`Failed to broadcast share update: ${error}`);
        }
      }

      return reply.send({
        message: `Document ${newStatus ? 'shared' : 'unshared'} successfully`,
        is_shared: newStatus
      });

    } catch (error) {
      fastify.log.error('Error toggling document share:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to toggle document sharing'
      });
    }
  });

  // POST /api/documents/:id/generate-flow - Regenerate flow map
  fastify.post('/:id/generate-flow', {
    preHandler: authenticateUser,
    schema: {
      description: 'Regenerate flow map for document',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            job_id: { type: 'string' }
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
        },
        429: {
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
      const { id } = request.params as { id: string };

      // Check rate limit
      const rateLimit = checkRateLimit(user.id);
      if (!rateLimit.allowed) {
        return reply.status(429).send({
          error: 'Too Many Requests',
          message: 'Rate limit exceeded. Try again later.'
        });
      }

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      if (document.user_id !== user.id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only modify your own documents'
        });
      }

      // Create new AI processing job for flow map generation
      const jobId = await aiWorker.createJob(id, user.id);

      return reply.send({
        message: 'Flow map generation started',
        job_id: jobId
      });

    } catch (error) {
      fastify.log.error('Error generating flow map:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to generate flow map'
      });
    }
  });

  // POST /api/documents/:id/generate-quiz - Regenerate quiz
  fastify.post('/:id/generate-quiz', {
    preHandler: authenticateUser,
    schema: {
      description: 'Regenerate quiz for document',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            job_id: { type: 'string' }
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
        },
        429: {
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
      const { id } = request.params as { id: string };

      // Check rate limit
      const rateLimit = checkRateLimit(user.id);
      if (!rateLimit.allowed) {
        return reply.status(429).send({
          error: 'Too Many Requests',
          message: 'Rate limit exceeded. Try again later.'
        });
      }

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      if (document.user_id !== user.id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only modify your own documents'
        });
      }

      // Create new AI processing job for quiz generation
      const jobId = await aiWorker.createJob(id, user.id);

      return reply.send({
        message: 'Quiz generation started',
        job_id: jobId
      });

    } catch (error) {
      fastify.log.error('Error generating quiz:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to generate quiz'
      });
    }
  });

  // POST /api/documents/:id/record-event - Record interaction event
  fastify.post('/:id/record-event', {
    preHandler: authenticateUser,
    schema: {
      description: 'Record document interaction event for monetization',
      tags: ['documents'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      body: {
        type: 'object',
        properties: {
          event: {
            type: 'string',
            enum: ['view', 'flow_use', 'quiz_use']
          }
        },
        required: ['event']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            message: { type: 'string' },
            earned_amount: { type: 'number' }
          }
        },
        400: {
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
      const { id } = request.params as { id: string };
      const { event } = request.body as { event: 'view' | 'flow_use' | 'quiz_use' };

      const document = await supabaseService.getDocument(id);
      if (!document) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'Document not found'
        });
      }

      // Check if user has access to this document
      const hasAccess = document.user_id === user.id || 
                       (document.documents_metadata && document.documents_metadata.is_shared);
      
      if (!hasAccess) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You do not have access to this document'
        });
      }

      // Process the interaction and award coins
      const earnedAmount = await monetizationService.processDocumentInteraction(
        user.id,
        id,
        event
      );

      return reply.send({
        message: `Event recorded successfully`,
        earned_amount: earnedAmount
      });

    } catch (error) {
      fastify.log.error('Error recording event:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to record event'
      });
    }
  });
}
