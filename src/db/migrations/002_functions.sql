-- Additional database functions for GrindFlow
-- These functions support the monetization system

-- Function to increment vault coins
CREATE OR REPLACE FUNCTION increment_vault_coins(
  user_id uuid,
  amount numeric
)
RETURNS void AS $$
BEGIN
  UPDATE user_profiles 
  SET vault_coins = vault_coins + amount,
      updated_at = now()
  WHERE id = user_id;
END;
$$ LANGUAGE plpgsql;

-- Function to decrement vault coins
CREATE OR REPLACE FUNCTION decrement_vault_coins(
  user_id uuid,
  amount numeric
)
RETURNS void AS $$
BEGIN
  UPDATE user_profiles 
  SET vault_coins = GREATEST(0, vault_coins - amount),
      updated_at = now()
  WHERE id = user_id;
END;
$$ LANGUAGE plpgsql;

-- Function to get user statistics
CREATE OR REPLACE FUNCTION get_user_stats(user_id uuid)
RETURNS TABLE(
  documents_uploaded bigint,
  documents_shared bigint,
  total_views bigint,
  total_earned numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COUNT(d.id) as documents_uploaded,
    COUNT(CASE WHEN dm.is_shared = true THEN 1 END) as documents_shared,
    COALESCE(SUM(dm.views), 0) as total_views,
    COALESCE(SUM(ml.amount), 0) as total_earned
  FROM documents d
  LEFT JOIN documents_metadata dm ON d.id = dm.document_id
  LEFT JOIN monetization_ledger ml ON d.user_id = ml.user_id AND ml.event_type != 'payout'
  WHERE d.user_id = user_id
  GROUP BY d.user_id;
END;
$$ LANGUAGE plpgsql;

-- Function to get document statistics
CREATE OR REPLACE FUNCTION get_document_stats(document_id uuid)
RETURNS TABLE(
  total_views bigint,
  total_flow_uses bigint,
  total_quiz_uses bigint,
  total_coins_earned numeric
) AS $$
DECLARE
  doc_rating numeric;
  base_view numeric := 0.01;
  base_flow numeric := 0.05;
  base_quiz numeric := 0.10;
  multiplier numeric;
BEGIN
  -- Get document rating
  SELECT ai_rating INTO doc_rating
  FROM documents_metadata
  WHERE document_id = get_document_stats.document_id;
  
  -- Calculate multiplier based on rating
  multiplier := GREATEST(0.5, LEAST(2.0, 1 + COALESCE(doc_rating, 5) - 5) / 10);
  
  RETURN QUERY
  SELECT 
    COALESCE(dm.views, 0) as total_views,
    COALESCE(dm.flow_uses, 0) as total_flow_uses,
    COALESCE(dm.quiz_uses, 0) as total_quiz_uses,
    (COALESCE(dm.views, 0) * base_view * multiplier + 
     COALESCE(dm.flow_uses, 0) * base_flow * multiplier + 
     COALESCE(dm.quiz_uses, 0) * base_quiz * multiplier) as total_coins_earned
  FROM documents_metadata dm
  WHERE dm.document_id = get_document_stats.document_id;
END;
$$ LANGUAGE plpgsql;

-- Function to clean up old jobs (for AI worker)
CREATE OR REPLACE FUNCTION cleanup_old_jobs(max_age_hours integer DEFAULT 24)
RETURNS integer AS $$
DECLARE
  deleted_count integer;
BEGIN
  -- This would be used if we store job status in the database
  -- For now, it's handled in the AI worker in-memory
  SELECT 0 INTO deleted_count;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to get platform statistics
CREATE OR REPLACE FUNCTION get_platform_stats()
RETURNS TABLE(
  total_users bigint,
  total_documents bigint,
  shared_documents bigint,
  total_coins_circulated numeric,
  average_rating numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    (SELECT COUNT(*) FROM user_profiles) as total_users,
    (SELECT COUNT(*) FROM documents) as total_documents,
    (SELECT COUNT(*) FROM documents_metadata WHERE is_shared = true) as shared_documents,
    (SELECT COALESCE(SUM(amount), 0) FROM monetization_ledger WHERE event_type != 'payout') as total_coins_circulated,
    (SELECT COALESCE(AVG(ai_rating), 0) FROM documents_metadata WHERE ai_rating IS NOT NULL) as average_rating;
END;
$$ LANGUAGE plpgsql;

-- Function to search documents
CREATE OR REPLACE FUNCTION search_documents(
  search_query text,
  sort_by text DEFAULT 'relevance',
  limit_count integer DEFAULT 20,
  offset_count integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  file_name text,
  content_type text,
  created_at timestamptz,
  user_id uuid,
  username text,
  ai_rating numeric,
  ai_critique text,
  views bigint,
  flow_uses bigint,
  quiz_uses bigint,
  relevance_score numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    d.id,
    d.file_name,
    d.content_type,
    d.created_at,
    d.user_id,
    up.username,
    dm.ai_rating,
    dm.ai_critique,
    dm.views,
    dm.flow_uses,
    dm.quiz_uses,
    CASE 
      WHEN LOWER(d.file_name) LIKE LOWER('%' || search_query || '%') THEN 1.0
      WHEN LOWER(dm.ai_critique) LIKE LOWER('%' || search_query || '%') THEN 0.5
      ELSE 0.0
    END + COALESCE(dm.ai_rating, 0) / 10 as relevance_score
  FROM documents d
  JOIN user_profiles up ON d.user_id = up.id
  JOIN documents_metadata dm ON d.id = dm.document_id
  WHERE dm.is_shared = true
    AND (LOWER(d.file_name) LIKE LOWER('%' || search_query || '%')
         OR LOWER(dm.ai_critique) LIKE LOWER('%' || search_query || '%'))
  ORDER BY 
    CASE 
      WHEN sort_by = 'rating' THEN dm.ai_rating
      WHEN sort_by = 'popularity' THEN dm.views
      ELSE relevance_score
    END DESC,
    d.created_at DESC
  LIMIT limit_count
  OFFSET offset_count;
END;
$$ LANGUAGE plpgsql;

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION increment_vault_coins(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_vault_coins(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_document_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_platform_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION search_documents(text, text, integer, integer) TO authenticated;
