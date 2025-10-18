import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { monetizationService } from '../src/services/monetization';
import { supabaseService } from '../src/services/supabase';

// Mock data
const mockUser = {
  id: 'test-user-id',
  username: 'testuser',
  vault_coins: 10.50,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z'
};

const mockDocument = {
  id: 'test-document-id',
  user_id: 'test-user-id',
  file_name: 'test.pdf',
  storage_path: 'documents/test-user-id/test.pdf',
  content_type: 'application/pdf',
  file_size: 1024,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z'
};

const mockMetadata = {
  document_id: 'test-document-id',
  ai_rating: 8.5,
  ai_critique: 'Great study material',
  flow_map_text: { tasks: [] },
  flow_map_image_path: null,
  quiz_id: null,
  views: 5,
  flow_uses: 2,
  quiz_uses: 1,
  is_shared: true,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z'
};

const mockTransactions = [
  {
    id: 'tx-1',
    user_id: 'test-user-id',
    document_id: 'test-document-id',
    event_type: 'view',
    amount: 0.01,
    reason: 'Earned coins for view',
    created_at: '2024-01-01T00:00:00Z'
  },
  {
    id: 'tx-2',
    user_id: 'test-user-id',
    document_id: 'test-document-id',
    event_type: 'flow_use',
    amount: 0.05,
    reason: 'Earned coins for flow use',
    created_at: '2024-01-01T00:01:00Z'
  }
];

describe('Monetization Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('calculateEarnedAmount', () => {
    it('should calculate correct amount for view event with high rating', () => {
      const amount = monetizationService.calculateEarnedAmount('view', 9.0);
      expect(amount).toBeCloseTo(0.014, 3); // 0.01 * 1.4 (high rating multiplier)
    });

    it('should calculate correct amount for flow_use event with low rating', () => {
      const amount = monetizationService.calculateEarnedAmount('flow_use', 3.0);
      expect(amount).toBeCloseTo(0.025, 3); // 0.05 * 0.5 (low rating multiplier)
    });

    it('should calculate correct amount for quiz_use event with average rating', () => {
      const amount = monetizationService.calculateEarnedAmount('quiz_use', 7.0);
      expect(amount).toBeCloseTo(0.12, 3); // 0.10 * 1.2 (average rating multiplier)
    });

    it('should respect minimum multiplier', () => {
      const amount = monetizationService.calculateEarnedAmount('view', 1.0);
      expect(amount).toBeCloseTo(0.005, 3); // 0.01 * 0.5 (minimum multiplier)
    });

    it('should respect maximum multiplier', () => {
      const amount = monetizationService.calculateEarnedAmount('view', 10.0);
      expect(amount).toBeCloseTo(0.02, 3); // 0.01 * 2.0 (maximum multiplier)
    });
  });

  describe('recordEvent', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          insert: jest.fn().mockResolvedValue({ error: null }),
          rpc: jest.fn().mockResolvedValue({ error: null })
        }))
      });
    });

    it('should record a view event successfully', async () => {
      await monetizationService.recordEvent(
        'test-user-id',
        'test-document-id',
        'view',
        0.01,
        'Test view event'
      );

      expect(supabaseService.getClient).toHaveBeenCalled();
    });

    it('should record a payout event successfully', async () => {
      await monetizationService.recordEvent(
        'test-user-id',
        null,
        'payout',
        5.0,
        'Test payout'
      );

      expect(supabaseService.getClient).toHaveBeenCalled();
    });

    it('should handle database errors', async () => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          insert: jest.fn().mockResolvedValue({ error: { message: 'Database error' } })
        }))
      });

      await expect(
        monetizationService.recordEvent(
          'test-user-id',
          'test-document-id',
          'view',
          0.01,
          'Test view event'
        )
      ).rejects.toThrow('Failed to record ledger entry');
    });
  });

  describe('processDocumentInteraction', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: mockMetadata, error: null })
            }))
          })),
          update: jest.fn(() => ({
            eq: jest.fn().mockResolvedValue({ error: null })
          })),
          insert: jest.fn().mockResolvedValue({ error: null }),
          rpc: jest.fn().mockResolvedValue({ error: null })
        }))
      });
    });

    it('should process view interaction and award coins', async () => {
      const earnedAmount = await monetizationService.processDocumentInteraction(
        'test-user-id',
        'test-document-id',
        'view'
      );

      expect(earnedAmount).toBeGreaterThan(0);
      expect(supabaseService.getClient).toHaveBeenCalled();
    });

    it('should process flow_use interaction and award coins', async () => {
      const earnedAmount = await monetizationService.processDocumentInteraction(
        'test-user-id',
        'test-document-id',
        'flow_use'
      );

      expect(earnedAmount).toBeGreaterThan(0);
    });

    it('should process quiz_use interaction and award coins', async () => {
      const earnedAmount = await monetizationService.processDocumentInteraction(
        'test-user-id',
        'test-document-id',
        'quiz_use'
      );

      expect(earnedAmount).toBeGreaterThan(0);
    });

    it('should handle missing document metadata', async () => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } })
            }))
          }))
        }))
      });

      await expect(
        monetizationService.processDocumentInteraction(
          'test-user-id',
          'non-existent-document',
          'view'
        )
      ).rejects.toThrow('Failed to get document metadata');
    });
  });

  describe('getWalletInfo', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: mockUser, error: null }),
              order: jest.fn(() => ({
                limit: jest.fn().mockResolvedValue({ data: mockTransactions, error: null })
              }))
            }))
          }))
        }))
      });
    });

    it('should return wallet information', async () => {
      const walletInfo = await monetizationService.getWalletInfo('test-user-id');

      expect(walletInfo).toMatchObject({
        vault_coins: 10.50,
        recent_transactions: mockTransactions,
        total_earned: 0.06, // 0.01 + 0.05
        total_spent: 0
      });
    });

    it('should handle missing user profile', async () => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } })
            }))
          }))
        }))
      });

      await expect(
        monetizationService.getWalletInfo('non-existent-user')
      ).rejects.toThrow('Failed to get user profile');
    });
  });

  describe('processPayout', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          insert: jest.fn().mockResolvedValue({ error: null }),
          rpc: jest.fn().mockResolvedValue({ error: null })
        }))
      });
    });

    it('should process payout successfully', async () => {
      // Mock getWalletInfo to return sufficient coins
      jest.spyOn(monetizationService, 'getWalletInfo').mockResolvedValue({
        vault_coins: 10.0,
        recent_transactions: [],
        total_earned: 10.0,
        total_spent: 0
      });

      await monetizationService.processPayout('test-user-id', 5.0, 'Test payout');

      expect(monetizationService.getWalletInfo).toHaveBeenCalledWith('test-user-id');
    });

    it('should reject payout with insufficient coins', async () => {
      // Mock getWalletInfo to return insufficient coins
      jest.spyOn(monetizationService, 'getWalletInfo').mockResolvedValue({
        vault_coins: 2.0,
        recent_transactions: [],
        total_earned: 2.0,
        total_spent: 0
      });

      await expect(
        monetizationService.processPayout('test-user-id', 5.0, 'Test payout')
      ).rejects.toThrow('Insufficient vault coins for payout');
    });
  });

  describe('getDocumentStats', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: mockMetadata, error: null })
            }))
          }))
        }))
      });
    });

    it('should return document statistics', async () => {
      const stats = await monetizationService.getDocumentStats('test-document-id');

      expect(stats).toMatchObject({
        total_views: 5,
        total_flow_uses: 2,
        total_quiz_uses: 1,
        total_coins_earned: expect.any(Number)
      });

      expect(stats.total_coins_earned).toBeGreaterThan(0);
    });

    it('should handle missing document metadata', async () => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } })
            }))
          }))
        }))
      });

      await expect(
        monetizationService.getDocumentStats('non-existent-document')
      ).rejects.toThrow('Failed to get document metadata');
    });
  });

  describe('getLeaderboard', () => {
    beforeEach(() => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn().mockResolvedValue({
                data: [
                  {
                    id: 'user-1',
                    username: 'user1',
                    vault_coins: 100,
                    monetization_ledger: [
                      { amount: 50, event_type: 'view' },
                      { amount: 30, event_type: 'flow_use' }
                    ]
                  },
                  {
                    id: 'user-2',
                    username: 'user2',
                    vault_coins: 80,
                    monetization_ledger: [
                      { amount: 40, event_type: 'view' },
                      { amount: 20, event_type: 'quiz_use' }
                    ]
                  }
                ],
                error: null
              })
            }))
          }))
        }))
      });
    });

    it('should return leaderboard data', async () => {
      const leaderboard = await monetizationService.getLeaderboard(10);

      expect(leaderboard).toHaveLength(2);
      expect(leaderboard[0]).toMatchObject({
        user_id: 'user-1',
        username: 'user1',
        vault_coins: 100,
        total_earned: 80 // 50 + 30
      });
      expect(leaderboard[1]).toMatchObject({
        user_id: 'user-2',
        username: 'user2',
        vault_coins: 80,
        total_earned: 60 // 40 + 20
      });
    });

    it('should handle database errors', async () => {
      (supabaseService.getClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn().mockResolvedValue({ data: null, error: { message: 'Database error' } })
            }))
          }))
        }))
      });

      await expect(
        monetizationService.getLeaderboard(10)
      ).rejects.toThrow('Failed to get leaderboard');
    });
  });
});
