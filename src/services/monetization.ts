import { supabaseService } from './supabase';

export interface MonetizationEvent {
  event: 'view' | 'flow_use' | 'quiz_use' | 'payout';
  amount: number;
  reason: string;
}

export interface MonetizationConfig {
  baseAmounts: {
    view: number;
    flow_use: number;
    quiz_use: number;
  };
  minMultiplier: number;
  maxMultiplier: number;
  ratingThreshold: number;
}

export interface WalletInfo {
  vault_coins: number;
  recent_transactions: Array<{
    id: string;
    event_type: string;
    amount: number;
    reason: string | null;
    created_at: string;
    document_id: string | null;
  }>;
  total_earned: number;
  total_spent: number;
}

class MonetizationService {
  private config: MonetizationConfig = {
    baseAmounts: {
      view: 0.01,
      flow_use: 0.05,
      quiz_use: 0.10
    },
    minMultiplier: 0.5,
    maxMultiplier: 2.0,
    ratingThreshold: 5.0
  };

  // Calculate earned amount based on AI rating and event type
  calculateEarnedAmount(eventType: 'view' | 'flow_use' | 'quiz_use', aiRating: number): number {
    const baseAmount = this.config.baseAmounts[eventType];
    
    // Calculate multiplier based on AI rating
    // Higher ratings = higher multiplier (up to 2x)
    // Lower ratings = lower multiplier (down to 0.5x)
    const ratingDifference = aiRating - this.config.ratingThreshold;
    const multiplier = Math.max(
      this.config.minMultiplier,
      Math.min(
        this.config.maxMultiplier,
        1 + (ratingDifference / 10)
      )
    );

    const earnedAmount = baseAmount * multiplier;
    return Math.round(earnedAmount * 100) / 100; // Round to 2 decimal places
  }

  // Record a monetization event
  async recordEvent(
    userId: string,
    documentId: string | null,
    eventType: 'view' | 'flow_use' | 'quiz_use' | 'payout',
    amount: number,
    reason: string
  ): Promise<void> {
    try {
      // Start a transaction
      const { error: ledgerError } = await supabaseService.getClient()
        .from('monetization_ledger')
        .insert({
          user_id: userId,
          document_id: documentId,
          event_type: eventType,
          amount,
          reason
        });

      if (ledgerError) {
        throw new Error(`Failed to record ledger entry: ${ledgerError.message}`);
      }

      // Update user's vault coins
      if (eventType !== 'payout') {
        const { error: updateError } = await supabaseService.getClient()
          .rpc('increment_vault_coins', {
            user_id: userId,
            amount: amount
          });

        if (updateError) {
          throw new Error(`Failed to update vault coins: ${updateError.message}`);
        }
      } else {
        // For payouts, subtract the amount
        const { error: updateError } = await supabaseService.getClient()
          .rpc('decrement_vault_coins', {
            user_id: userId,
            amount: amount
          });

        if (updateError) {
          throw new Error(`Failed to update vault coins: ${updateError.message}`);
        }
      }
    } catch (error) {
      console.error('Error recording monetization event:', error);
      throw error;
    }
  }

  // Process document interaction and award coins
  async processDocumentInteraction(
    userId: string,
    documentId: string,
    eventType: 'view' | 'flow_use' | 'quiz_use'
  ): Promise<number> {
    try {
      // Get document metadata to check AI rating
      const { data: metadata, error: metadataError } = await supabaseService.getClient()
        .from('documents_metadata')
        .select('ai_rating, views, flow_uses, quiz_uses')
        .eq('document_id', documentId)
        .single();

      if (metadataError) {
        throw new Error(`Failed to get document metadata: ${metadataError.message}`);
      }

      const aiRating = metadata.ai_rating || 5.0; // Default to 5.0 if no rating
      const earnedAmount = this.calculateEarnedAmount(eventType, aiRating);

      // Record the event
      await this.recordEvent(
        userId,
        documentId,
        eventType,
        earnedAmount,
        `Earned ${earnedAmount} coins for ${eventType} on document ${documentId}`
      );

      // Update document counters
      const updateField = eventType === 'view' ? 'views' : 
                         eventType === 'flow_use' ? 'flow_uses' : 'quiz_uses';
      
      const { error: counterError } = await supabaseService.getClient()
        .from('documents_metadata')
        .update({
          [updateField]: (metadata[updateField] || 0) + 1
        })
        .eq('document_id', documentId);

      if (counterError) {
        console.warn(`Failed to update document counter: ${counterError.message}`);
      }

      return earnedAmount;
    } catch (error) {
      console.error('Error processing document interaction:', error);
      throw error;
    }
  }

  // Get user's wallet information
  async getWalletInfo(userId: string, limit: number = 20): Promise<WalletInfo> {
    try {
      // Get user profile for vault coins
      const { data: profile, error: profileError } = await supabaseService.getClient()
        .from('user_profiles')
        .select('vault_coins')
        .eq('id', userId)
        .single();

      if (profileError) {
        throw new Error(`Failed to get user profile: ${profileError.message}`);
      }

      // Get recent transactions
      const { data: transactions, error: transactionsError } = await supabaseService.getClient()
        .from('monetization_ledger')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (transactionsError) {
        throw new Error(`Failed to get transactions: ${transactionsError.message}`);
      }

      // Calculate totals
      const totalEarned = transactions
        ?.filter(t => t.event_type !== 'payout')
        .reduce((sum, t) => sum + t.amount, 0) || 0;

      const totalSpent = transactions
        ?.filter(t => t.event_type === 'payout')
        .reduce((sum, t) => sum + t.amount, 0) || 0;

      return {
        vault_coins: profile.vault_coins || 0,
        recent_transactions: transactions || [],
        total_earned: totalEarned,
        total_spent: totalSpent
      };
    } catch (error) {
      console.error('Error getting wallet info:', error);
      throw error;
    }
  }

  // Process payout (withdraw coins)
  async processPayout(userId: string, amount: number, reason: string): Promise<void> {
    try {
      // Check if user has enough coins
      const walletInfo = await this.getWalletInfo(userId);
      if (walletInfo.vault_coins < amount) {
        throw new Error('Insufficient vault coins for payout');
      }

      // Record payout
      await this.recordEvent(
        userId,
        null,
        'payout',
        amount,
        reason
      );
    } catch (error) {
      console.error('Error processing payout:', error);
      throw error;
    }
  }

  // Get monetization statistics for a document
  async getDocumentStats(documentId: string): Promise<{
    total_views: number;
    total_flow_uses: number;
    total_quiz_uses: number;
    total_coins_earned: number;
  }> {
    try {
      // Get document metadata
      const { data: metadata, error: metadataError } = await supabaseService.getClient()
        .from('documents_metadata')
        .select('views, flow_uses, quiz_uses, ai_rating')
        .eq('document_id', documentId)
        .single();

      if (metadataError) {
        throw new Error(`Failed to get document metadata: ${metadataError.message}`);
      }

      const aiRating = metadata.ai_rating || 5.0;
      
      // Calculate total coins earned from this document
      const viewCoins = this.calculateEarnedAmount('view', aiRating) * (metadata.views || 0);
      const flowCoins = this.calculateEarnedAmount('flow_use', aiRating) * (metadata.flow_uses || 0);
      const quizCoins = this.calculateEarnedAmount('quiz_use', aiRating) * (metadata.quiz_uses || 0);
      
      const totalCoinsEarned = viewCoins + flowCoins + quizCoins;

      return {
        total_views: metadata.views || 0,
        total_flow_uses: metadata.flow_uses || 0,
        total_quiz_uses: metadata.quiz_uses || 0,
        total_coins_earned: Math.round(totalCoinsEarned * 100) / 100
      };
    } catch (error) {
      console.error('Error getting document stats:', error);
      throw error;
    }
  }

  // Get leaderboard of top earners
  async getLeaderboard(limit: number = 10): Promise<Array<{
    user_id: string;
    username: string;
    vault_coins: number;
    total_earned: number;
  }>> {
    try {
      const { data, error } = await supabaseService.getClient()
        .from('user_profiles')
        .select(`
          id,
          username,
          vault_coins,
          monetization_ledger!inner(amount, event_type)
        `)
        .order('vault_coins', { ascending: false })
        .limit(limit);

      if (error) {
        throw new Error(`Failed to get leaderboard: ${error.message}`);
      }

      // Process the data to calculate total earned
      const processedData = data?.map(user => {
        const totalEarned = user.monetization_ledger
          ?.filter((entry: any) => entry.event_type !== 'payout')
          .reduce((sum: number, entry: any) => sum + entry.amount, 0) || 0;

        return {
          user_id: user.id,
          username: user.username,
          vault_coins: user.vault_coins,
          total_earned: totalEarned
        };
      }) || [];

      return processedData;
    } catch (error) {
      console.error('Error getting leaderboard:', error);
      throw error;
    }
  }
}

export const monetizationService = new MonetizationService();
export default monetizationService;
