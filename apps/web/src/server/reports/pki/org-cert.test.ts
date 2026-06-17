import { describe, it, expect } from 'vitest';
import forge from 'node-forge';
import { generateSelfSignedP12 } from './org-cert';

describe('generateSelfSignedP12', () => {
  it('produces a P12 that opens with the passphrase and contains a key + cert', () => {
    const { p12, serialNumber, commonName } = generateSelfSignedP12('Gallium-10 Dev Signer', 'pw');
    const asn1 = forge.asn1.fromDer(p12.toString('binary'));
    const parsed = forge.pkcs12.pkcs12FromAsn1(asn1, 'pw');
    const keyBags = parsed.getBags({ bagType: '1.2.840.113549.1.12.10.1.2' })['1.2.840.113549.1.12.10.1.2'] ?? [];
    const certBags = parsed.getBags({ bagType: '1.2.840.113549.1.12.10.1.3' })['1.2.840.113549.1.12.10.1.3'] ?? [];
    expect(keyBags.length).toBeGreaterThan(0);
    expect(certBags.length).toBeGreaterThan(0);
    expect(serialNumber).toMatch(/^[0-9a-fA-F]+$/);
    expect(commonName).toBe('Gallium-10 Dev Signer');
  });
});
