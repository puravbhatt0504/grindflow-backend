import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { supabaseService } from '../services/supabase';

// Request schemas
const GetFeedSchema = z.object({
  query: z.object({
    sort: z.enum(['rating', 'popularity']).default('rating'),
    limit: z.string().regex(/^\d+$/).transform(Number).default(20),
    cursor: z.string().optional()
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

export async function feedRoutes(fastify: FastifyInstance) {
  // GET /api/feed - Get shared documents feed
  fastify.get('/', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get shared documents feed',
      tags: ['feed'],
      querystring: {
        type: 'object',
        properties: {
          sort: {
            type: 'string',
            enum: ['rating', 'popularity'],
            default: 'rating'
          },
          limit: {
            type: 'string',
            pattern: '^\\d+$',
            default: '20'
          },
          cursor: {
            type: 'string',
            description: 'Pagination cursor (ISO timestamp)'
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
                  user_id: { type: 'string' },
                  username: { type: 'string' },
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
                  download_url: { type: 'string', nullable: true }
                }
              }
            },
            pagination: {
              type: 'object',
              properties: {
                has_more: { type: 'boolean' },
                next_cursor: { type: 'string', nullable: true },
                total_count: { type: 'number' }
              }
            }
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
      const { sort, limit, cursor } = request.query as {
        sort: 'rating' | 'popularity';
        limit: number;
        cursor?: string;
      };

      // Validate limit
      const validatedLimit = Math.min(Math.max(limit, 1), 100);

      // Get shared documents
      const documents = await supabaseService.getSharedDocuments({
        sort,
        limit: validatedLimit,
        cursor
      });

      // Process documents to include download URLs and format response
      const processedDocuments = await Promise.all(
        documents.map(async (doc) => {
          let downloadUrl = null;
          try {
            const { data: signedUrl } = await supabaseService.getSignedUrl(
              doc.storage_path,
              3600 // 1 hour expiry
            );
            downloadUrl = signedUrl?.signedUrl || null;
          } catch (error) {
            fastify.log.warn(`Failed to generate download URL for document ${doc.id}: ${error}`);
          }

          return {
            id: doc.id,
            file_name: doc.file_name,
            content_type: doc.content_type,
            file_size: doc.file_size,
            created_at: doc.created_at,
            user_id: doc.user_id,
            username: doc.user_profiles?.username || 'Unknown',
            metadata: doc.documents_metadata || null,
            download_url: downloadUrl
          };
        })
      );

      // Determine pagination info
      const hasMore = documents.length === validatedLimit;
      const nextCursor = hasMore && documents.length > 0 
        ? documents[documents.length - 1].created_at 
        : null;

      // Get total count of shared documents
      const { count: totalCount } = await supabaseService.getClient()
        .from('documents_metadata')
        .select('*', { count: 'exact', head: true })
        .eq('is_shared', true);

      return reply.send({
        documents: processedDocuments,
        pagination: {
          has_more: hasMore,
          next_cursor: nextCursor,
          total_count: totalCount || 0
        }
      });

    } catch (error) {
      fastify.log.error('Error getting feed:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get feed'
      });
    }
  });

  // GET /api/feed/trending - Get trending documents
  fastify.get('/trending', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get trending documents based on recent activity',
      tags: ['feed'],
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
            enum: ['day', 'week', 'month'],
            default: 'week'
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
                  created_at: { type: 'string' },
                  user_id: { type: 'string' },
                  username: { type: 'string' },
                  metadata: {
                    type: 'object',
                    properties: {
                      ai_rating: { type: 'number', nullable: true },
                      views: { type: 'number' },
                      flow_uses: { type: 'number' },
                      quiz_uses: { type: 'number' }
                    }
                  },
                  trend_score: { type: 'number' }
                }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { limit, timeframe } = request.query as {
        limit: number;
        timeframe: 'day' | 'week' | 'month';
      };

      const validatedLimit = Math.min(Math.max(limit, 1), 50);

      // Calculate time threshold based on timeframe
      const now = new Date();
      const timeThreshold = new Date();
      switch (timeframe) {
        case 'day':
          timeThreshold.setDate(now.getDate() - 1);
          break;
        case 'week':
          timeThreshold.setDate(now.getDate() - 7);
          break;
        case 'month':
          timeThreshold.setMonth(now.getMonth() - 1);
          break;
      }

      // Get trending documents based on recent activity
      const { data: trendingDocs, error } = await supabaseService.getClient()
        .from('documents')
        .select(`
          id,
          file_name,
          content_type,
          created_at,
          user_id,
          user_profiles(username),
          documents_metadata(
            ai_rating,
            views,
            flow_uses,
            quiz_uses,
            is_shared
          )
        `)
        .eq('documents_metadata.is_shared', true)
        .gte('documents_metadata.updated_at', timeThreshold.toISOString())
        .order('documents_metadata.views', { ascending: false })
        .limit(validatedLimit);

      if (error) {
        throw new Error(`Failed to get trending documents: ${error.message}`);
      }

      // Calculate trend scores and process documents
      const processedDocuments = (trendingDocs || []).map((doc) => {
        const metadata = doc.documents_metadata;
        const trendScore = (metadata?.views || 0) * 1 + 
                          (metadata?.flow_uses || 0) * 2 + 
                          (metadata?.quiz_uses || 0) * 3;

        return {
          id: doc.id,
          file_name: doc.file_name,
          content_type: doc.content_type,
          created_at: doc.created_at,
          user_id: doc.user_id,
          username: doc.user_profiles?.username || 'Unknown',
          metadata: {
            ai_rating: metadata?.ai_rating,
            views: metadata?.views || 0,
            flow_uses: metadata?.flow_uses || 0,
            quiz_uses: metadata?.quiz_uses || 0
          },
          trend_score: trendScore
        };
      }).sort((a, b) => b.trend_score - a.trend_score);

      return reply.send({
        documents: processedDocuments
      });

    } catch (error) {
      fastify.log.error('Error getting trending documents:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get trending documents'
      });
    }
  });

  // GET /api/feed/search - Search shared documents
  fastify.get('/search', {
    preHandler: authenticateUser,
    schema: {
      description: 'Search shared documents',
      tags: ['feed'],
      querystring: {
        type: 'object',
        properties: {
          q: {
            type: 'string',
            minLength: 1,
            description: 'Search query'
          },
          sort: {
            type: 'string',
            enum: ['rating', 'popularity', 'relevance'],
            default: 'relevance'
          },
          limit: {
            type: 'string',
            pattern: '^\\d+$',
            default: '20'
          },
          cursor: {
            type: 'string',
            description: 'Pagination cursor'
          }
        },
        required: ['q']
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
                  created_at: { type: 'string' },
                  user_id: { type: 'string' },
                  username: { type: 'string' },
                  metadata: {
                    type: 'object',
                    properties: {
                      ai_rating: { type: 'number', nullable: true },
                      ai_critique: { type: 'string', nullable: true },
                      views: { type: 'number' },
                      flow_uses: { type: 'number' },
                      quiz_uses: { type: 'number' }
                    }
                  },
                  relevance_score: { type: 'number' }
                }
              }
            },
            pagination: {
              type: 'object',
              properties: {
                has_more: { type: 'boolean' },
                next_cursor: { type: 'string', nullable: true },
                total_count: { type: 'number' }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { q, sort, limit, cursor } = request.query as {
        q: string;
        sort: 'rating' | 'popularity' | 'relevance';
        limit: number;
        cursor?: string;
      };

      const validatedLimit = Math.min(Math.max(limit, 1), 100);

      // Simple text search in file names and AI critiques
      let query = supabaseService.getClient()
        .from('documents')
        .select(`
          id,
          file_name,
          content_type,
          created_at,
          user_id,
          user_profiles(username),
          documents_metadata(
            ai_rating,
            ai_critique,
            views,
            flow_uses,
            quiz_uses,
            is_shared
          )
        `)
        .eq('documents_metadata.is_shared', true)
        .or(`file_name.ilike.%${q}%,documents_metadata.ai_critique.ilike.%${q}%`);

      // Apply sorting
      if (sort === 'rating') {
        query = query.order('documents_metadata.ai_rating', { ascending: false });
      } else if (sort === 'popularity') {
        query = query.order('documents_metadata.views', { ascending: false });
      } else {
        // For relevance, we'll sort by a combination of factors
        query = query.order('documents_metadata.views', { ascending: false });
      }

      // Apply pagination
      if (cursor) {
        query = query.gt('created_at', cursor);
      }

      const { data: searchResults, error } = await query.limit(validatedLimit);

      if (error) {
        throw new Error(`Search failed: ${error.message}`);
      }

      // Process results and calculate relevance scores
      const processedDocuments = (searchResults || []).map((doc) => {
        const metadata = doc.documents_metadata;
        const fileNameMatch = doc.file_name.toLowerCase().includes(q.toLowerCase()) ? 1 : 0;
        const critiqueMatch = metadata?.ai_critique?.toLowerCase().includes(q.toLowerCase()) ? 0.5 : 0;
        const relevanceScore = fileNameMatch + critiqueMatch + (metadata?.ai_rating || 0) / 10;

        return {
          id: doc.id,
          file_name: doc.file_name,
          content_type: doc.content_type,
          created_at: doc.created_at,
          user_id: doc.user_id,
          username: doc.user_profiles?.username || 'Unknown',
          metadata: {
            ai_rating: metadata?.ai_rating,
            ai_critique: metadata?.ai_critique,
            views: metadata?.views || 0,
            flow_uses: metadata?.flow_uses || 0,
            quiz_uses: metadata?.quiz_uses || 0
          },
          relevance_score: relevanceScore
        };
      });

      // Sort by relevance if that's the requested sort
      if (sort === 'relevance') {
        processedDocuments.sort((a, b) => b.relevance_score - a.relevance_score);
      }

      // Determine pagination info
      const hasMore = searchResults?.length === validatedLimit;
      const nextCursor = hasMore && searchResults && searchResults.length > 0 
        ? searchResults[searchResults.length - 1].created_at 
        : null;

      return reply.send({
        documents: processedDocuments,
        pagination: {
          has_more: hasMore,
          next_cursor: nextCursor,
          total_count: processedDocuments.length
        }
      });

    } catch (error) {
      fastify.log.error('Error searching documents:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to search documents'
      });
    }
  });

  // GET /api/feed/categories - Get document categories/tags
  fastify.get('/categories', {
    preHandler: authenticateUser,
    schema: {
      description: 'Get available document categories based on content types',
      tags: ['feed'],
      response: {
        200: {
          type: 'object',
          properties: {
            categories: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  count: { type: 'number' },
                  content_types: { type: 'array', items: { type: 'string' } }
                }
              }
            }
          }
        }
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // Get content type distribution from shared documents
      const { data: contentTypeStats, error } = await supabaseService.getClient()
        .from('documents')
        .select(`
          content_type,
          documents_metadata!inner(is_shared)
        `)
        .eq('documents_metadata.is_shared', true);

      if (error) {
        throw new Error(`Failed to get category stats: ${error.message}`);
      }

      // Group by content type and create categories
      const categoryMap = new Map<string, { count: number; contentTypes: Set<string> }>();
      
      (contentTypeStats || []).forEach((doc) => {
        const contentType = doc.content_type || 'unknown';
        let categoryName = 'Other';
        
        if (contentType.includes('pdf')) {
          categoryName = 'PDF Documents';
        } else if (contentType.includes('word') || contentType.includes('document')) {
          categoryName = 'Word Documents';
        } else if (contentType.includes('text')) {
          categoryName = 'Text Files';
        } else if (contentType.includes('markdown')) {
          categoryName = 'Markdown';
        } else if (contentType.includes('csv')) {
          categoryName = 'Spreadsheets';
        }

        if (!categoryMap.has(categoryName)) {
          categoryMap.set(categoryName, { count: 0, contentTypes: new Set() });
        }
        
        const category = categoryMap.get(categoryName)!;
        category.count++;
        category.contentTypes.add(contentType);
      });

      const categories = Array.from(categoryMap.entries()).map(([name, data]) => ({
        name,
        count: data.count,
        content_types: Array.from(data.contentTypes)
      })).sort((a, b) => b.count - a.count);

      return reply.send({
        categories
      });

    } catch (error) {
      fastify.log.error('Error getting categories:', error);
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to get categories'
      });
    }
  });
}
