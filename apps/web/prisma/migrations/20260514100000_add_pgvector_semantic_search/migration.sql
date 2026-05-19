-- AI Tier 2: pgvector extension + semantic search tables
-- Hand-written because Prisma cannot generate DDL for the `vector` type.

CREATE EXTENSION IF NOT EXISTS vector;

-- search_index: one row per entity (entity_type + entity_id = unique).
-- Updated by the embed-beneficiary BullMQ job on every create/update.
CREATE TABLE search_index (
  id           VARCHAR(50)  NOT NULL DEFAULT gen_random_uuid()::varchar,
  entity_type  VARCHAR(50)  NOT NULL,
  entity_id    VARCHAR(50)  NOT NULL,
  content      TEXT         NOT NULL,
  embedding    vector(1536),
  office_id    VARCHAR(50),
  created_at   TIMESTAMP(0) DEFAULT NOW(),
  updated_at   FLOAT        DEFAULT 0,
  PRIMARY KEY (id),
  CONSTRAINT search_index_entity_uq UNIQUE (entity_type, entity_id)
);

CREATE INDEX search_index_entity_type_idx ON search_index(entity_type);
CREATE INDEX search_index_office_id_idx   ON search_index(office_id);
-- HNSW index: no pre-existing data required (unlike IVFFlat which needs ANALYZE).
CREATE INDEX search_index_embedding_idx   ON search_index USING hnsw (embedding vector_cosine_ops);

-- dms_chunk: text chunks extracted from DMS files, each with its own embedding.
-- One document can produce many chunks (1 000-char windows, 100-char overlap).
CREATE TABLE dms_chunk (
  id           VARCHAR(50)  NOT NULL DEFAULT gen_random_uuid()::varchar,
  document_id  VARCHAR(50)  NOT NULL,
  chunk_index  INTEGER      NOT NULL DEFAULT 0,
  content      TEXT         NOT NULL,
  embedding    vector(1536),
  created_at   TIMESTAMP(0) DEFAULT NOW(),
  PRIMARY KEY (id),
  CONSTRAINT dms_chunk_doc_chunk_uq UNIQUE (document_id, chunk_index)
);

CREATE INDEX dms_chunk_document_id_idx ON dms_chunk(document_id);
CREATE INDEX dms_chunk_embedding_idx   ON dms_chunk USING hnsw (embedding vector_cosine_ops);

-- library: add NL-search embedding + AI-generated content columns.
ALTER TABLE library
  ADD COLUMN IF NOT EXISTS embedding     vector(1536),
  ADD COLUMN IF NOT EXISTS ai_summary    TEXT,
  ADD COLUMN IF NOT EXISTS ai_transcript TEXT;

CREATE INDEX library_embedding_idx ON library USING hnsw (embedding vector_cosine_ops);
