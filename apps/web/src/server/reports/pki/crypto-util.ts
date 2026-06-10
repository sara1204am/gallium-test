// At-rest secret encryption now lives in @ga10/shared (shared by web + worker so
// both sign in-process with one implementation). Re-exported here so existing
// importers keep their stable `@/server/reports/pki/crypto-util` path.
export { encryptPrivateKey, decryptPrivateKey } from '@ga10/shared/reports/pki/crypto-util';
