import 'dotenv/config';
import Fastify, { FastifyInstance, FastifyServerOptions } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { authRoutes } from './routes/auth';
import { uploadRoutes } from './routes/upload';
import { documentsRoutes } from './routes/documents';
import { feedRoutes } from './routes/feed';
import { usersRoutes } from './routes/users';
import { aiWorker } from './jobs/aiWorker';

// Server configuration
const serverOptions: FastifyServerOptions = {
  logger: {
    level: process.env.LOG_LEVEL || 'info'
  },
  bodyLimit: 50 * 1024 * 1024, // 50MB
  maxParamLength: 1000
};

// Create Fastify instance
const fastify: FastifyInstance = Fastify(serverOptions);

// Health check endpoint
fastify.get('/health', {
  schema: {
    description: 'Health check endpoint',
    tags: ['health'],
    response: {
      200: {
        type: 'object',
        properties: {
          status: { type: 'string' },
          timestamp: { type: 'string' },
          uptime: { type: 'number' },
          version: { type: 'string' }
        }
      }
    }
  }
}, async (request, reply) => {
  return {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0'
  };
});

// Root endpoint
fastify.get('/', {
  schema: {
    description: 'API root endpoint',
    tags: ['root'],
    response: {
      200: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          version: { type: 'string' },
          documentation: { type: 'string' },
          endpoints: {
            type: 'object',
            properties: {
              auth: { type: 'string' },
              upload: { type: 'string' },
              documents: { type: 'string' },
              feed: { type: 'string' },
              users: { type: 'string' }
            }
          }
        }
      }
    }
  }
}, async (request, reply) => {
  return {
    message: 'GrindFlow API - AI-powered peer-to-peer knowledge exchange platform',
    version: process.env.npm_package_version || '1.0.0',
    documentation: '/docs',
    endpoints: {
      auth: '/api/auth',
      upload: '/api/upload',
      documents: '/api/documents',
      feed: '/api/feed',
      users: '/api/users'
    }
  };
});

// Error handler
fastify.setErrorHandler((error, request, reply) => {
  fastify.log.error(error);

  // Handle validation errors
  if (error.validation) {
    return reply.status(400).send({
      error: 'Validation Error',
      message: 'Invalid request data',
      details: error.validation
    });
  }

  // Handle rate limit errors
  if (error.statusCode === 429) {
    return reply.status(429).send({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please try again later.'
    });
  }

  // Handle file size errors
  if (error.code === 'FST_ERR_BODY_TOO_LARGE') {
    return reply.status(413).send({
      error: 'Payload Too Large',
      message: 'Request body exceeds the maximum allowed size'
    });
  }

  // Handle multipart errors
  if (error.code === 'FST_ERR_MULTIPART_INVALID_CONTENT_TYPE') {
    return reply.status(400).send({
      error: 'Bad Request',
      message: 'Invalid content type for file upload'
    });
  }

  // Default error response
  const statusCode = error.statusCode || 500;
  const message = statusCode === 500 ? 'Internal Server Error' : error.message;

  return reply.status(statusCode).send({
    error: statusCode === 500 ? 'Internal Server Error' : 'Error',
    message
  });
});

// Not found handler
fastify.setNotFoundHandler((request, reply) => {
  return reply.status(404).send({
    error: 'Not Found',
    message: `Route ${request.method}:${request.url} not found`,
    available_endpoints: {
      auth: '/api/auth',
      upload: '/api/upload',
      documents: '/api/documents',
      feed: '/api/feed',
      users: '/api/users',
      health: '/health',
      docs: '/docs'
    }
  });
});

// Graceful shutdown handler
const gracefulShutdown = async (signal: string) => {
  fastify.log.info(`Received ${signal}, shutting down gracefully...`);
  
  try {
    // Clean up AI worker
    aiWorker.cleanupOldJobs(0); // Clean up all old jobs
    
    // Close server
    await fastify.close();
    fastify.log.info('Server closed successfully');
    process.exit(0);
  } catch (error) {
    fastify.log.error('Error during shutdown:', error);
    process.exit(1);
  }
};

// Register shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Unhandled rejection handler
process.on('unhandledRejection', (reason, promise) => {
  fastify.log.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Uncaught exception handler
process.on('uncaughtException', (error) => {
  fastify.log.error('Uncaught Exception:', error);
  process.exit(1);
});

// Main server startup function
async function start() {
  try {
    // Register CORS
    await fastify.register(cors, {
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
    });

    // Register rate limiting
    await fastify.register(rateLimit, {
      max: 100, // 100 requests per window
      timeWindow: '1 minute',
      errorResponseBuilder: (request, context) => ({
        error: 'Too Many Requests',
        message: `Rate limit exceeded, retry in ${Math.round(context.after)} seconds`,
        retryAfter: Math.round(context.after)
      })
    });

    // Register API routes
    await fastify.register(authRoutes, { prefix: '/api/auth' });
    await fastify.register(uploadRoutes, { prefix: '/api/upload' });
    await fastify.register(documentsRoutes, { prefix: '/api/documents' });
    await fastify.register(feedRoutes, { prefix: '/api/feed' });
    await fastify.register(usersRoutes, { prefix: '/api/users' });

    // Register Swagger documentation
    await fastify.register(require('@fastify/swagger'), {
      swagger: {
        info: {
          title: 'GrindFlow API',
          description: 'AI-powered peer-to-peer knowledge exchange platform',
          version: '1.0.0',
          contact: {
            name: 'GrindFlow Team',
            email: 'support@grindflow.app'
          },
          license: {
            name: 'MIT',
            url: 'https://opensource.org/licenses/MIT'
          }
        },
        host: process.env.API_HOST || 'localhost:3000',
        schemes: process.env.NODE_ENV === 'production' ? ['https'] : ['http', 'https'],
        consumes: ['application/json', 'multipart/form-data'],
        produces: ['application/json'],
        tags: [
          { name: 'health', description: 'Health check endpoints' },
          { name: 'root', description: 'Root API endpoints' },
          { name: 'auth', description: 'Authentication and user management' },
          { name: 'upload', description: 'Document upload and processing' },
          { name: 'documents', description: 'Document management and AI features' },
          { name: 'feed', description: 'Shared documents feed and discovery' },
          { name: 'users', description: 'User profiles and monetization' }
        ],
        securityDefinitions: {
          Bearer: {
            type: 'apiKey',
            name: 'Authorization',
            in: 'header',
            description: 'JWT token obtained from Supabase Auth'
          }
        }
      }
    });

    await fastify.register(require('@fastify/swagger-ui'), {
      routePrefix: '/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: false
      },
      uiHooks: {
        onRequest: function (request, reply, next) {
          next();
        },
        preHandler: function (request, reply, next) {
          next();
        }
      },
      staticCSP: true,
      transformStaticCSP: (header) => header,
      transformSpecification: (swaggerObject, request, reply) => {
        return swaggerObject;
      },
      transformSpecificationClone: true
    });

    // Start the server
    const port = parseInt(process.env.PORT || '3000', 10);
    const host = process.env.HOST || '0.0.0.0';

    await fastify.listen({ port, host });

    fastify.log.info(`🚀 GrindFlow API server running on http://${host}:${port}`);
    fastify.log.info(`📚 API documentation available at http://${host}:${port}/docs`);
    fastify.log.info(`🏥 Health check available at http://${host}:${port}/health`);

    // Log AI worker status
    const workerStats = aiWorker.getStats();
    fastify.log.info(`🤖 AI Worker status: ${workerStats.completedJobs} completed, ${workerStats.pendingJobs} pending, ${workerStats.failedJobs} failed`);

  } catch (error) {
    fastify.log.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Start the server
if (require.main === module) {
  start();
}

export default fastify;
