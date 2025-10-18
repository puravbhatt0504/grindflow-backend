-- GrindFlow Database Schema
-- This migration creates all necessary tables for the GrindFlow platform

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- User profiles table (extends Supabase auth.users)
CREATE TABLE user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  share_status boolean DEFAULT false,
  vault_coins numeric DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Documents table (stores uploaded files metadata)
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES user_profiles(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  content_type text,
  file_size bigint,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Documents metadata table (AI-generated content and analytics)
CREATE TABLE documents_metadata (
  document_id uuid PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  ai_rating numeric CHECK (ai_rating >= 0 AND ai_rating <= 10),
  ai_critique text,
  flow_map_text jsonb,
  flow_map_image_path text,
  quiz_id uuid,
  views bigint DEFAULT 0,
  flow_uses bigint DEFAULT 0,
  quiz_uses bigint DEFAULT 0,
  is_shared boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Quizzes table (AI-generated questions for documents)
CREATE TABLE quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid REFERENCES documents(id) ON DELETE CASCADE,
  questions jsonb NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Monetization ledger (tracks all coin transactions)
CREATE TABLE monetization_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES user_profiles(id) ON DELETE CASCADE,
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  event_type text CHECK (event_type IN ('view','flow_use','quiz_use','payout')),
  amount numeric NOT NULL,
  reason text,
  created_at timestamptz DEFAULT now()
);

-- Indexes for better performance
CREATE INDEX idx_documents_user_id ON documents(user_id);
CREATE INDEX idx_documents_metadata_shared ON documents_metadata(is_shared) WHERE is_shared = true;
CREATE INDEX idx_documents_metadata_rating ON documents_metadata(ai_rating DESC);
CREATE INDEX idx_monetization_ledger_user_id ON monetization_ledger(user_id);
CREATE INDEX idx_monetization_ledger_created_at ON monetization_ledger(created_at DESC);

-- RLS (Row Level Security) policies
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE monetization_ledger ENABLE ROW LEVEL SECURITY;

-- User profiles policies
CREATE POLICY "Users can view all profiles" ON user_profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON user_profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON user_profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- Documents policies
CREATE POLICY "Users can view own documents" ON documents FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can view shared documents" ON documents FOR SELECT USING (
  id IN (SELECT document_id FROM documents_metadata WHERE is_shared = true)
);
CREATE POLICY "Users can insert own documents" ON documents FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own documents" ON documents FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own documents" ON documents FOR DELETE USING (auth.uid() = user_id);

-- Documents metadata policies
CREATE POLICY "Users can view own document metadata" ON documents_metadata FOR SELECT USING (
  document_id IN (SELECT id FROM documents WHERE user_id = auth.uid())
);
CREATE POLICY "Users can view shared document metadata" ON documents_metadata FOR SELECT USING (is_shared = true);
CREATE POLICY "Users can update own document metadata" ON documents_metadata FOR UPDATE USING (
  document_id IN (SELECT id FROM documents WHERE user_id = auth.uid())
);
CREATE POLICY "Users can insert own document metadata" ON documents_metadata FOR INSERT WITH CHECK (
  document_id IN (SELECT id FROM documents WHERE user_id = auth.uid())
);

-- Quizzes policies
CREATE POLICY "Users can view own document quizzes" ON quizzes FOR SELECT USING (
  document_id IN (SELECT id FROM documents WHERE user_id = auth.uid())
);
CREATE POLICY "Users can view shared document quizzes" ON quizzes FOR SELECT USING (
  document_id IN (SELECT id FROM documents WHERE user_id IN (
    SELECT id FROM user_profiles WHERE share_status = true
  ))
);
CREATE POLICY "Users can insert own document quizzes" ON quizzes FOR INSERT WITH CHECK (
  document_id IN (SELECT id FROM documents WHERE user_id = auth.uid())
);

-- Monetization ledger policies
CREATE POLICY "Users can view own ledger" ON monetization_ledger FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "System can insert ledger entries" ON monetization_ledger FOR INSERT WITH CHECK (true);

-- Functions for updating timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_user_profiles_updated_at BEFORE UPDATE ON user_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_documents_metadata_updated_at BEFORE UPDATE ON documents_metadata FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_quizzes_updated_at BEFORE UPDATE ON quizzes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
