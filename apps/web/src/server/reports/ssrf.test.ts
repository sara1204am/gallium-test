import { describe, it, expect } from 'vitest';
import { validateDatasourceUrl } from './datasource-resolver';

const blocked = [
  'http://localhost/x',
  'http://127.0.0.1/',
  'http://127.5.5.5/',
  'http://[::1]/',
  'http://0.0.0.0/',
  'http://169.254.169.254/latest/meta-data/',
  'http://2130706433/',
  'http://0x7f000001/',
  'http://10.0.0.5/',
  'http://192.168.1.1/',
  'http://172.16.0.1/',
  'ftp://example.com/',
];

describe('validateDatasourceUrl', () => {
  it.each(blocked)('blocks %s', (u) => {
    expect(() => validateDatasourceUrl(u)).toThrow();
  });

  it('allows a public host', () => {
    expect(() => validateDatasourceUrl('https://api.example.com/data')).not.toThrow();
  });
});
