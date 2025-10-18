import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { supabaseService } from '../services/supabase';

// Request schemas
const GetMeSchema = z.object({
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const CreateProfileSchema = z.object({
  body: z.object({
    username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const UpdateProfileSchema = z.object({
  body: z.object({
    username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/).optional(),
    share_status: z.boolean().optional()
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

    // Attach user to request
    (request as any).user = user;
  } catch (error) {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Invalid token'
    });
  }
}

export async function authRoutes(fastify: FastifyInstance) {
  // GET /api/me - Get current user profile
  fastify.get('/me', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get current user profile',
      tags: ['auth'],
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            username: { type: 'string' },
            share_status: { type: 'boolean' },
            vault_coins: { type: 'number' },
            created_at: { type: 'string' },
            updated_at: { type: 'string' }
          }
        },
        401: {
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
      
      // Get or create user profile
      let profile;
      try {
        profile = await supabaseService.getUserProfile(user.id);
      } catch (error) {
        // Profile doesn't exist, create it
        const username = user.email?.split('@')[0] || `user_${user.id.substring(0, 8)}`;
        profile = await supabaseService.createUserProfile({
          id: user.id,
          username: username
        });
      }

      return reply.send({
        id: user.id,
        email: user.email,
        username: profile.username,
        share_status: profile.share_status,
        vault_coins: profile.vault_coins,
        created_at: profile.created_at,
        updated_at: profile.updated_at
      });
    } catch (error) {
      fastify.log.error('Error getting user profile:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get user profile'
      });
    }
  });

  // POST /api/auth/profile - Create or update user profile
  fastify.post('/profile', {
    preHandler: authenticateUser,
    schema: {
      description: 'Create or update user profile',
      tags: ['auth'],
      body: {
        type: 'object',
        properties: {
          username: {
            type: 'string',
            minLength: 3,
            maxLength: 30,
            pattern: '^[a-zA-Z0-9_]+$'
          }
        },
        required: ['username']
      },
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            username: { type: 'string' },
            share_status: { type: 'boolean' },
            vault_coins: { type: 'number' },
            created_at: { type: 'string' },
            updated_at: { type: 'string' }
          }
        },
        400: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            message: { type: 'string' }
          }
        },
        409: {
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
      const { username } = request.body as { username: string };

      // Check if username is already taken
      try {
        const existingProfile = await supabaseService.getClient()
          .from('user_profiles')
          .select('id')
          .eq('username', username)
          .neq('id', user.id)
          .single();

        if (existingProfile) {
          return reply.status(409).send({
            error: 'Conflict',
            message: 'Username is already taken'
          });
        }
      } catch (error) {
        // Username is available
      }

      // Create or update profile
      let profile;
      try {
        profile = await supabaseService.getUserProfile(user.id);
        // Update existing profile
        profile = await supabaseService.updateUserProfile(user.id, { username });
      } catch (error) {
        // Create new profile
        profile = await supabaseService.createUserProfile({
          id: user.id,
          username
        });
      }

      return reply.send({
        id: profile.id,
        username: profile.username,
        share_status: profile.share_status,
        vault_coins: profile.vault_coins,
        created_at: profile.created_at,
        updated_at: profile.updated_at
      });
    } catch (error) {
      fastify.log.error('Error creating/updating profile:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to create/update profile'
      });
    }
  });

  // PATCH /api/auth/profile - Update user profile
  fastify.patch('/profile', {
    preHandler: authenticateUser,
    schema: {
      description: 'Update user profile',
      tags: ['auth'],
      body: {
        type: 'object',
        properties: {
          username: {
            type: 'string',
            minLength: 3,
            maxLength: 30,
            pattern: '^[a-zA-Z0-9_]+$'
          },
          share_status: { type: 'boolean' }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            username: { type: 'string' },
            share_status: { type: 'boolean' },
            vault_coins: { type: 'number' },
            created_at: { type: 'string' },
            updated_at: { type: 'string' }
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
      const updates = request.body as { username?: string; share_status?: boolean };

      // Check if username is being updated and if it's available
      if (updates.username) {
        try {
          const existingProfile = await supabaseService.getClient()
            .from('user_profiles')
            .select('id')
            .eq('username', updates.username)
            .neq('id', user.id)
            .single();

          if (existingProfile) {
            return reply.status(409).send({
              error: 'Conflict',
              message: 'Username is already taken'
            });
          }
        } catch (error) {
          // Username is available
        }
      }

      // Update profile
      const profile = await supabaseService.updateUserProfile(user.id, updates);

      return reply.send({
        id: profile.id,
        username: profile.username,
        share_status: profile.share_status,
        vault_coins: profile.vault_coins,
        created_at: profile.created_at,
        updated_at: profile.updated_at
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'User profile not found'
        });
      }

      fastify.log.error('Error updating profile:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to update profile'
      });
    }
  });

  // GET /api/auth/verify - Verify JWT token
  fastify.get('/verify', {
    preHandler: authenticateUser,
    schema: {
      description: 'Verify JWT token',
      tags: ['auth'],
      response: {
        200: {
          type: 'object',
          properties: {
            valid: { type: 'boolean' },
            user: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                email: { type: 'string' }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    
    return reply.send({
      valid: true,
      user: {
        id: user.id,
        email: user.email
      }
    });
  });
}
