import { beforeEach, describe, expect, it, vi } from 'vitest';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('./client', () => ({ s3Client: { send } }));
vi.mock('./env', () => ({ storageEnv: { MINIO_BUCKET: 'test-bucket' } }));
vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockResolvedValue('https://signed.example/part'),
}));

import {
  createMultipartUpload,
  presignUploadPart,
  completeMultipartUpload,
  abortMultipartUpload,
  listParts,
  headObject,
  getObjectRange,
} from './multipart';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

beforeEach(() => {
  send.mockReset();
  vi.mocked(getSignedUrl).mockClear();
});

describe('createMultipartUpload', () => {
  it('returns the S3-assigned UploadId', async () => {
    send.mockResolvedValue({ UploadId: 'up-1' });
    await expect(createMultipartUpload('k', 'application/pdf')).resolves.toBe('up-1');
  });

  it('throws when S3 omits the UploadId', async () => {
    send.mockResolvedValue({});
    await expect(createMultipartUpload('k', 'application/pdf')).rejects.toThrow(/UploadId/);
  });
});

describe('presignUploadPart', () => {
  it('delegates to getSignedUrl with the provided TTL', async () => {
    const url = await presignUploadPart('k', 'up-1', 3, 600);
    expect(url).toBe('https://signed.example/part');
    expect(vi.mocked(getSignedUrl).mock.calls[0]?.[2]).toEqual({ expiresIn: 600 });
  });
});

describe('completeMultipartUpload', () => {
  it('strips quotes from the returned ETag', async () => {
    send.mockResolvedValue({ ETag: '"final-etag"' });
    const etag = await completeMultipartUpload('k', 'up-1', [{ partNumber: 1, etag: 'e1' }]);
    expect(etag).toBe('final-etag');
  });

  it('returns empty string when no ETag is present', async () => {
    send.mockResolvedValue({});
    await expect(completeMultipartUpload('k', 'up-1', [])).resolves.toBe('');
  });
});

describe('abortMultipartUpload', () => {
  it('issues the abort command', async () => {
    send.mockResolvedValue({});
    await abortMultipartUpload('k', 'up-1');
    expect(send).toHaveBeenCalledOnce();
  });
});

describe('listParts', () => {
  it('collects parts across truncated pages and skips incomplete entries', async () => {
    send
      .mockResolvedValueOnce({
        Parts: [{ PartNumber: 1, ETag: 'e1' }, { PartNumber: 2 /* no ETag */ }],
        IsTruncated: true,
        NextPartNumberMarker: '2',
      })
      .mockResolvedValueOnce({
        Parts: [{ PartNumber: 3, ETag: 'e3' }],
        IsTruncated: false,
      });
    const parts = await listParts('k', 'up-1');
    expect(parts).toEqual([
      { PartNumber: 1, ETag: 'e1' },
      { PartNumber: 3, ETag: 'e3' },
    ]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('headObject', () => {
  it('maps content length and type', async () => {
    send.mockResolvedValue({ ContentLength: 42, ContentType: 'application/pdf' });
    await expect(headObject('k')).resolves.toEqual({ contentLength: 42, contentType: 'application/pdf' });
  });

  it('defaults a missing content length to 0', async () => {
    send.mockResolvedValue({});
    await expect(headObject('k')).resolves.toEqual({ contentLength: 0, contentType: undefined });
  });
});

describe('getObjectRange', () => {
  it('concatenates streamed chunks into a Buffer', async () => {
    async function* body() {
      yield Buffer.from('AB');
      yield new Uint8Array([67, 68]); // CD
    }
    send.mockResolvedValue({ Body: body() });
    const buf = await getObjectRange('k', 4);
    expect(buf.toString()).toBe('ABCD');
  });

  it('throws on an empty body', async () => {
    send.mockResolvedValue({ Body: undefined });
    await expect(getObjectRange('k', 4)).rejects.toThrow(/empty body/);
  });
});
