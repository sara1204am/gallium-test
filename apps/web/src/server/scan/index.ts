// Env-selected virus scanner. Import the `scanner` singleton; never construct
// a concrete scanner at a call site.
//
//   import { scanner } from '@/server/scan';
//   const result = await scanner.scanStream(stream);
//
// `FILE_SCANNER=clamav` → ClamAvScanner (TCP to the `clamav` service).
// `FILE_SCANNER=stub` (default) → StubScanner (dev/test/CI; flags EICAR).

import { ClamAvScanner } from './clamav';
import { scanEnv } from './env';
import { StubScanner } from './stub';
import type { FileScanner } from './types';

export type { FileScanner, ScanResult } from './types';
export { validateMagicBytes } from './magic-bytes';
export type { MagicByteResult } from './magic-bytes';

export const scanner: FileScanner =
  scanEnv.FILE_SCANNER === 'clamav' ? new ClamAvScanner() : new StubScanner();
