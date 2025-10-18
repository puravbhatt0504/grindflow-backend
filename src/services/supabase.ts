import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface Database {
  public: {
    Tables: {
      user_profiles: {
        Row: {
          id: string;
          username: string;
          share_status: boolean;
          vault_coins: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username: string;
          share_status?: boolean;
          vault_coins?: number;
        };
        Update: {
          username?: string;
          share_status?: boolean;
          vault_coins?: number;
        };
      };
      documents: {
        Row: {
          id: string;
          user_id: string;
          file_name: string;
          storage_path: string;
          content_type: string | null;
          file_size: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          file_name: string;
          storage_path: string;
          content_type?: string | null;
          file_size?: number | null;
        };
        Update: {
          file_name?: string;
          storage_path?: string;
          content_type?: string | null;
          file_size?: number | null;
        };
      };
      documents_metadata: {
        Row: {
          document_id: string;
          ai_rating: number | null;
          ai_critique: string | null;
          flow_map_text: any | null;
          flow_map_image_path: string | null;
          quiz_id: string | null;
          views: number;
          flow_uses: number;
          quiz_uses: number;
          is_shared: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          document_id: string;
          ai_rating?: number | null;
          ai_critique?: string | null;
          flow_map_text?: any | null;
          flow_map_image_path?: string | null;
          quiz_id?: string | null;
          views?: number;
          flow_uses?: number;
          quiz_uses?: number;
          is_shared?: boolean;
        };
        Update: {
          ai_rating?: number | null;
          ai_critique?: string | null;
          flow_map_text?: any | null;
          flow_map_image_path?: string | null;
          quiz_id?: string | null;
          views?: number;
          flow_uses?: number;
          quiz_uses?: number;
          is_shared?: boolean;
        };
      };
      quizzes: {
        Row: {
          id: string;
          document_id: string;
          questions: any;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          document_id: string;
          questions: any;
        };
        Update: {
          questions?: any;
        };
      };
      monetization_ledger: {
        Row: {
          id: string;
          user_id: string;
          document_id: string | null;
          event_type: 'view' | 'flow_use' | 'quiz_use' | 'payout';
          amount: number;
          reason: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          document_id?: string | null;
          event_type: 'view' | 'flow_use' | 'quiz_use' | 'payout';
          amount: number;
          reason?: string | null;
        };
      };
    };
  };
}

class SupabaseService {
  private client: SupabaseClient<Database>;
  private storageBucket: string;

  constructor() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_KEY;
    this.storageBucket = process.env.SUPABASE_STORAGE_BUCKET || 'documents';

    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing Supabase configuration. Please check SUPABASE_URL and SUPABASE_KEY environment variables.');
    }

    this.client = createClient<Database>(supabaseUrl, supabaseKey);
  }

  getClient(): SupabaseClient<Database> {
    return this.client;
  }

  getStorageBucket(): string {
    return this.storageBucket;
  }

  // Auth helpers
  async verifyJWT(token: string) {
    try {
      const { data: { user }, error } = await this.client.auth.getUser(token);
      if (error) throw error;
      return user;
    } catch (error) {
      throw new Error('Invalid JWT token');
    }
  }

  // User profile operations
  async getUserProfile(userId: string) {
    const { data, error } = await this.client
      .from('user_profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) throw error;
    return data;
  }

  async createUserProfile(profile: Database['public']['Tables']['user_profiles']['Insert']) {
    const { data, error } = await this.client
      .from('user_profiles')
      .insert(profile)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async updateUserProfile(userId: string, updates: Database['public']['Tables']['user_profiles']['Update']) {
    const { data, error } = await this.client
      .from('user_profiles')
      .update(updates)
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // Document operations
  async createDocument(document: Database['public']['Tables']['documents']['Insert']) {
    const { data, error } = await this.client
      .from('documents')
      .insert(document)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async getDocument(documentId: string) {
    const { data, error } = await this.client
      .from('documents')
      .select(`
        *,
        documents_metadata(*),
        quizzes(*)
      `)
      .eq('id', documentId)
      .single();

    if (error) throw error;
    return data;
  }

  async getUserDocuments(userId: string) {
    const { data, error } = await this.client
      .from('documents')
      .select(`
        *,
        documents_metadata(*)
      `)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data;
  }

  // Document metadata operations
  async createDocumentMetadata(metadata: Database['public']['Tables']['documents_metadata']['Insert']) {
    const { data, error } = await this.client
      .from('documents_metadata')
      .insert(metadata)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async updateDocumentMetadata(documentId: string, updates: Database['public']['Tables']['documents_metadata']['Update']) {
    const { data, error } = await this.client
      .from('documents_metadata')
      .update(updates)
      .eq('document_id', documentId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // Quiz operations
  async createQuiz(quiz: Database['public']['Tables']['quizzes']['Insert']) {
    const { data, error } = await this.client
      .from('quizzes')
      .insert(quiz)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // Feed operations
  async getSharedDocuments(options: {
    sort: 'rating' | 'popularity';
    limit: number;
    cursor?: string;
  }) {
    let query = this.client
      .from('documents')
      .select(`
        *,
        documents_metadata(*),
        user_profiles(username)
      `)
      .eq('documents_metadata.is_shared', true);

    if (options.sort === 'rating') {
      query = query.order('documents_metadata.ai_rating', { ascending: false });
    } else {
      query = query.order('documents_metadata.views', { ascending: false });
    }

    if (options.cursor) {
      query = query.gt('created_at', options.cursor);
    }

    const { data, error } = await query.limit(options.limit);

    if (error) throw error;
    return data;
  }

  // Storage operations
  async uploadFile(filePath: string, file: Buffer, contentType: string) {
    const { data, error } = await this.client.storage
      .from(this.storageBucket)
      .upload(filePath, file, {
        contentType,
        upsert: false
      });

    if (error) throw error;
    return data;
  }

  async getSignedUrl(filePath: string, expiresIn: number = 3600) {
    const { data, error } = await this.client.storage
      .from(this.storageBucket)
      .createSignedUrl(filePath, expiresIn);

    if (error) throw error;
    return data;
  }

  async deleteFile(filePath: string) {
    const { error } = await this.client.storage
      .from(this.storageBucket)
      .remove([filePath]);

    if (error) throw error;
  }

  // Realtime operations
  async broadcastFeedUpdate(documentId: string, metadata: any) {
    const { error } = await this.client
      .channel('feed-updates')
      .send({
        type: 'broadcast',
        event: 'document-updated',
        payload: {
          document_id: documentId,
          metadata
        }
      });

    if (error) throw error;
  }
}

export const supabaseService = new SupabaseService();
export default supabaseService;
