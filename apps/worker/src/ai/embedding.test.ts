// embedding service: embed/embedBatch call the OpenAI embeddings API; chunkText
// and fmtVector are pure. We mock the openai SDK and a mutable env.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const embeddingsCreate = vi.fn();
const OpenAICtor = vi.fn(() => ({ embeddings: { create: embeddingsCreate } }));
vi.mock('openai', () => ({ default: OpenAICtor }));

const env: Record<string, unknown> = {
  AI_EMBEDDING_MODEL: 'embed-test',
  AI_EMBEDDING_DIMS: 4,
};
vi.mock('../env', () => ({ env }));

beforeEach(() => {
  vi.resetModules();
  embeddingsCreate.mockReset();
  OpenAICtor.mockClear();
  env.AI_EMBEDDING_KEY = 'ek';
  env.AI_EMBEDDING_BASE_URL = undefined;
  env.AI_EMBEDDING_MODEL = 'embed-test';
  env.AI_EMBEDDING_DIMS = 4;
});

async function load() {
  return import('./embedding');
}

describe('embed', () => {
  it('calls the embeddings API with the model + dims and returns the vector', async () => {
    embeddingsCreate.mockResolvedValue({ data: [{ embedding: [1, 2, 3, 4] }] });
    const { embed } = await load();
    const v = await embed('hello');
    expect(v).toEqual([1, 2, 3, 4]);
    expect(embeddingsCreate).toHaveBeenCalledWith({
      model: 'embed-test',
      input: 'hello',
      dimensions: 4,
    });
  });

  it('truncates very long input to 8000 chars', async () => {
    embeddingsCreate.mockResolvedValue({ data: [{ embedding: [] }] });
    const { embed } = await load();
    await embed('a'.repeat(9000));
    const arg = embeddingsCreate.mock.calls[0]?.[0] as { input: string };
    expect(arg.input.length).toBe(8000);
  });

  it('returns an empty array when the API yields no data', async () => {
    embeddingsCreate.mockResolvedValue({ data: [] });
    const { embed } = await load();
    expect(await embed('x')).toEqual([]);
  });

  it('throws when no embedding key is configured', async () => {
    env.AI_EMBEDDING_KEY = undefined;
    const { embed } = await load();
    await expect(embed('x')).rejects.toThrow(/Embedding key not configured/);
  });

  it('uses AI_EMBEDDING_BASE_URL when set', async () => {
    env.AI_EMBEDDING_BASE_URL = 'https://embed.local/v1';
    embeddingsCreate.mockResolvedValue({ data: [{ embedding: [] }] });
    const { embed } = await load();
    await embed('x');
    expect(OpenAICtor).toHaveBeenCalledWith({ apiKey: 'ek', baseURL: 'https://embed.local/v1' });
  });
});

describe('embedBatch', () => {
  it('returns [] without calling the API for an empty input', async () => {
    const { embedBatch } = await load();
    expect(await embedBatch([])).toEqual([]);
    expect(embeddingsCreate).not.toHaveBeenCalled();
  });

  it('maps each result embedding for a batch', async () => {
    embeddingsCreate.mockResolvedValue({ data: [{ embedding: [1] }, { embedding: [2] }] });
    const { embedBatch } = await load();
    expect(await embedBatch(['a', 'b'])).toEqual([[1], [2]]);
  });
});

describe('fmtVector', () => {
  it('formats a vector as a bracketed comma list', async () => {
    const { fmtVector } = await load();
    expect(fmtVector([1, 2.5, 3])).toBe('[1,2.5,3]');
  });
});

describe('chunkText', () => {
  it('returns a single chunk for short-but-meaningful text', async () => {
    const { chunkText } = await load();
    const text = 'x'.repeat(50);
    expect(chunkText(text)).toEqual([text]);
  });

  it('drops chunks that are 20 chars or shorter after trimming', async () => {
    const { chunkText } = await load();
    expect(chunkText('   short   ')).toEqual([]);
  });

  it('splits long text into overlapping 1000-char chunks', async () => {
    const { chunkText } = await load();
    const chunks = chunkText('a'.repeat(2500));
    // step = 1000 - 100 overlap = 900 → starts at 0, 900, 1800 → 3 chunks
    expect(chunks.length).toBe(3);
    expect(chunks[0]?.length).toBe(1000);
  });
});
