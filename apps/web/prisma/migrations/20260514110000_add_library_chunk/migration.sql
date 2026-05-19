-- AI Tier 2 Library pipeline: text chunks extracted from library documents.
-- Separate from dms_chunk because library items have their own lifecycle
-- (publish → embed → RAG) independent of the DMS upload flow.

CREATE TABLE library_chunk (
  id           VARCHAR(50)  NOT NULL DEFAULT gen_random_uuid()::varchar,
  library_id   VARCHAR(50)  NOT NULL,
  chunk_index  INTEGER      NOT NULL DEFAULT 0,
  content      TEXT         NOT NULL,
  embedding    vector(1536),
  created_at   TIMESTAMP(0) DEFAULT NOW(),
  PRIMARY KEY (id),
  CONSTRAINT library_chunk_lib_chunk_uq UNIQUE (library_id, chunk_index)
);

CREATE INDEX library_chunk_library_id_idx ON library_chunk(library_id);
CREATE INDEX library_chunk_embedding_idx  ON library_chunk USING hnsw (embedding vector_cosine_ops);
