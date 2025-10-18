import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { supabaseService } from '../services/supabase';
import { monetizationService } from '../services/monetization';

// Request schemas
const GetUserWalletSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid user ID format')
  }),
  query: z.object({
    limit: z.string().regex(/^\d+$/).transform(Number).default(20),
    offset: z.string().regex(/^\d+$/).transform(Number).default(0)
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const GetUserProfileSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid user ID format')
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const GetUserDocumentsSchema = z.object({
  params: z.object({
    id: z.string().uuid('Invalid user ID format')
  }),
  query: z.object({
    limit: z.string().regex(/^\d+$/).transform(Number).default(20),
    offset: z.string().regex(/^\d+$/).transform(Number).default(0),
    include_private: z.string().transform(val => val === 'true').default(false)
  }),
  headers: z.object({
    authorization: z.string().regex(/^Bearer\s+.+$/, 'Invalid authorization header format')
  })
});

const GetLeaderboardSchema = z.object({
  query: z.object({
    limit: z.string().regex(/^\d+$/).transform(Number).default(10),
    timeframe: z.enum(['all', 'week', 'month']).default('all')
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

export async function usersRoutes(fastify: FastifyInstance) {
  // GET /api/users/:id/wallet - Get user wallet information
  fastify.get('/:id/wallet', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get user wallet information and transaction history',
      tags: ['users'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      querystring: {
        type: 'object',
        properties: {
          limit: {
            type: 'string',
            pattern: '^\\d+$',
            default: '20'
          },
          offset: {
            type: 'string',
            pattern: '^\\d+$',
            default: '0'
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            user_id: { type: 'string' },
            username: { type: 'string' },
            vault_coins: { type: 'number' },
            total_earned: { type: 'number' },
            total_spent: { type: 'number' },
            recent_transactions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  event_type: { type: 'string' },
                  amount: { type: 'number' },
                  reason: { type: 'string', nullable: true },
                  created_at: { type: 'string' },
                  document_id: { type: 'string', nullable: true }
                }
              }
            },
            pagination: {
              type: 'object',
              properties: {
                limit: { type: 'number' },
                offset: { type: 'number' },
                has_more: { type: 'boolean' }
              }
            }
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
      const { limit, offset } = request.query as { limit: number; offset: number };

      // Check if user is accessing their own wallet or if they have permission
      if (user.id !== id) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only access your own wallet'
        });
      }

      // Get wallet information
      const walletInfo = await monetizationService.getWalletInfo(id, limit);

      // Get user profile for username
      const profile = await supabaseService.getUserProfile(id);

      // Paginate transactions
      const paginatedTransactions = walletInfo.recent_transactions.slice(offset, offset + limit);
      const hasMore = walletInfo.recent_transactions.length > offset + limit;

      return reply.send({
        user_id: id,
        username: profile.username,
        vault_coins: walletInfo.vault_coins,
        total_earned: walletInfo.total_earned,
        total_spent: walletInfo.total_spent,
        recent_transactions: paginatedTransactions,
        pagination: {
          limit,
          offset,
          has_more: hasMore
        }
      });

    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'User not found'
        });
      }

      fastify.log.error('Error getting user wallet:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get user wallet'
      });
    }
  });

  // GET /api/users/:id/profile - Get user profile
  fastify.get('/:id/profile', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get user profile information',
      tags: ['users'],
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
            username: { type: 'string' },
            share_status: { type: 'boolean' },
            vault_coins: { type: 'number' },
            created_at: { type: 'string' },
            updated_at: { type: 'string' },
            stats: {
              type: 'object',
              properties: {
                documents_uploaded: { type: 'number' },
                documents_shared: { type: 'number' },
                total_views: { type: 'number' },
                total_earned: { type: 'number' }
              }
            }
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
      const { id } = request.params as { id: string };

      // Get user profile
      const profile = await supabaseService.getUserProfile(id);

      // Get user statistics
      const { data: documents } = await supabaseService.getClient()
        .from('documents')
        .select(`
          id,
          documents_metadata(views, is_shared)
        `)
        .eq('user_id', id);

      const { data: walletInfo } = await monetizationService.getWalletInfo(id, 1);

      const stats = {
        documents_uploaded: documents?.length || 0,
        documents_shared: documents?.filter(d => d.documents_metadata?.is_shared).length || 0,
        total_views: documents?.reduce((sum, d) => sum + (d.documents_metadata?.views || 0), 0) || 0,
        total_earned: walletInfo?.total_earned || 0
      };

      return reply.send({
        id: profile.id,
        username: profile.username,
        share_status: profile.share_status,
        vault_coins: profile.vault_coins,
        created_at: profile.created_at,
        updated_at: profile.updated_at,
        stats
      });

    } catch (error) {
      if (error instanceof Error && error.message.includes('not found')) {
        return reply.status(404).send({
          error: 'Not Found',
          message: 'User not found'
        });
      }

      fastify.log.error('Error getting user profile:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get user profile'
      });
    }
  });

  // GET /api/users/:id/documents - Get user's documents
  fastify.get('/:id/documents', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get user documents',
      tags: ['users'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }
        },
        required: ['id']
      },
      querystring: {
        type: 'object',
        properties: {
          limit: {
            type: 'string',
            pattern: '^\\d+$',
            default: '20'
          },
          offset: {
            type: 'string',
            pattern: '^\\d+$',
            default: '0'
          },
          include_private: {
            type: 'string',
            enum: ['true', 'false'],
            default: 'false'
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            documents: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  file_name: { type: 'string' },
                  content_type: { type: 'string' },
                  file_size: { type: 'number' },
                  created_at: { type: 'string' },
                  metadata: {
                    type: 'object',
                    properties: {
                      ai_rating: { type: 'number', nullable: true },
                      views: { type: 'number' },
                      flow_uses: { type: 'number' },
                      quiz_uses: { type: 'number' },
                      is_shared: { type: 'boolean' }
                    }
                  }
                }
              }
            },
            pagination: {
              type: 'object',
              properties: {
                limit: { type: 'number' },
                offset: { type: 'number' },
                has_more: { type: 'boolean' },
                total_count: { type: 'number' }
              }
            }
          }
        },
        403: {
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
      const { limit, offset, include_private } = request.query as {
        limit: number;
        offset: number;
        include_private: boolean;
      };

      // Check if user is accessing their own documents or if they have permission
      if (user.id !== id && !include_private) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'You can only access your own documents'
        });
      }

      // Get user documents
      const documents = await supabaseService.getUserDocuments(id);

      // Filter based on privacy settings
      let filteredDocuments = documents;
      if (user.id !== id && !include_private) {
        filteredDocuments = documents.filter(doc => doc.documents_metadata?.is_shared);
      }

      // Apply pagination
      const paginatedDocuments = filteredDocuments.slice(offset, offset + limit);
      const hasMore = filteredDocuments.length > offset + limit;

      // Format response
      const formattedDocuments = paginatedDocuments.map(doc => ({
        id: doc.id,
        file_name: doc.file_name,
        content_type: doc.content_type,
        file_size: doc.file_size,
        created_at: doc.created_at,
        metadata: {
          ai_rating: doc.documents_metadata?.ai_rating,
          views: doc.documents_metadata?.views || 0,
          flow_uses: doc.documents_metadata?.flow_uses || 0,
          quiz_uses: doc.documents_metadata?.quiz_uses || 0,
          is_shared: doc.documents_metadata?.is_shared || false
        }
      }));

      return reply.send({
        documents: formattedDocuments,
        pagination: {
          limit,
          offset,
          has_more: hasMore,
          total_count: filteredDocuments.length
        }
      });

    } catch (error) {
      fastify.log.error('Error getting user documents:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get user documents'
      });
    }
  });

  // GET /api/users/leaderboard - Get user leaderboard
  fastify.get('/leaderboard', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get user leaderboard by vault coins',
      tags: ['users'],
      querystring: {
        type: 'object',
        properties: {
          limit: {
            type: 'string',
            pattern: '^\\d+$',
            default: '10'
          },
          timeframe: {
            type: 'string',
            enum: ['all', 'week', 'month'],
            default: 'all'
          }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            leaderboard: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  rank: { type: 'number' },
                  user_id: { type: 'string' },
                  username: { type: 'string' },
                  vault_coins: { type: 'number' },
                  total_earned: { type: 'number' }
                }
              }
            },
            current_user_rank: {
              type: 'object',
              properties: {
                rank: { type: 'number' },
                user_id: { type: 'string' },
                username: { type: 'string' },
                vault_coins: { type: 'number' },
                total_earned: { type: 'number' }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { limit, timeframe } = request.query as {
        limit: number;
        timeframe: 'all' | 'week' | 'month';
      };

      const validatedLimit = Math.min(Math.max(limit, 1), 100);

      // Get leaderboard
      const leaderboard = await monetizationService.getLeaderboard(validatedLimit);

      // Add rank to each entry
      const rankedLeaderboard = leaderboard.map((entry, index) => ({
        rank: index + 1,
        ...entry
      }));

      // Find current user's rank
      let currentUserRank = null;
      if (timeframe === 'all') {
        // For all-time leaderboard, we need to get the full ranking
        const allUsers = await monetizationService.getLeaderboard(1000);
        const userIndex = allUsers.findIndex(entry => entry.user_id === user.id);
        if (userIndex !== -1) {
          const userEntry = allUsers[userIndex];
          currentUserRank = {
            rank: userIndex + 1,
            ...userEntry
          };
        }
      }

      return reply.send({
        leaderboard: rankedLeaderboard,
        current_user_rank: currentUserRank
      });

    } catch (error) {
      fastify.log.error('Error getting leaderboard:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get leaderboard'
      });
    }
  });

  // GET /api/users/stats - Get platform statistics
  fastify.get('/stats', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get platform statistics',
      tags: ['users'],
      response: {
        200: {
          type: 'object',
          properties: {
            total_users: { type: 'number' },
            total_documents: { type: 'number' },
            shared_documents: { type: 'number' },
            total_coins_circulated: { type: 'number' },
            average_rating: { type: 'number' },
            top_categories: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  count: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // Get platform statistics
      const [
        { count: totalUsers },
        { count: totalDocuments },
        { count: sharedDocuments },
        { data: ratingData },
        { data: categoryData }
      ] = await Promise.all([
        supabaseService.getClient()
          .from('user_profiles')
          .select('*', { count: 'exact', head: true }),
        supabaseService.getClient()
          .from('documents')
          .select('*', { count: 'exact', head: true }),
        supabaseService.getClient()
          .from('documents_metadata')
          .select('*', { count: 'exact', head: true })
          .eq('is_shared', true),
        supabaseService.getClient()
          .from('documents_metadata')
          .select('ai_rating')
          .not('ai_rating', 'is', null),
        supabaseService.getClient()
          .from('documents')
          .select('content_type')
          .eq('documents_metadata.is_shared', true)
      ]);

      // Calculate average rating
      const averageRating = ratingData && ratingData.length > 0
        ? ratingData.reduce((sum, doc) => sum + (doc.ai_rating || 0), 0) / ratingData.length
        : 0;

      // Calculate category distribution
      const categoryMap = new Map<string, number>();
      (categoryData || []).forEach(doc => {
        const contentType = doc.content_type || 'unknown';
        let category = 'Other';
        
        if (contentType.includes('pdf')) category = 'PDF';
        else if (contentType.includes('word')) category = 'Word';
        else if (contentType.includes('text')) category = 'Text';
        else if (contentType.includes('markdown')) category = 'Markdown';
        else if (contentType.includes('csv')) category = 'Spreadsheet';

        categoryMap.set(category, (categoryMap.get(category) || 0) + 1);
      });

      const topCategories = Array.from(categoryMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      // Calculate total coins circulated (simplified)
      const { data: ledgerData } = await supabaseService.getClient()
        .from('monetization_ledger')
        .select('amount')
        .neq('event_type', 'payout');

      const totalCoinsCirculated = ledgerData?.reduce((sum, entry) => sum + entry.amount, 0) || 0;

      return reply.send({
        total_users: totalUsers || 0,
        total_documents: totalDocuments || 0,
        shared_documents: sharedDocuments || 0,
        total_coins_circulated: Math.round(totalCoinsCirculated * 100) / 100,
        average_rating: Math.round(averageRating * 10) / 10,
        top_categories: topCategories
      });

    } catch (error) {
      fastify.log.error('Error getting platform stats:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get platform statistics'
      });
    }
  });
}
