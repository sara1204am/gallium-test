// k6 load test — GET /api/beneficiaries
//
// Gate: p95 ≤ 200 ms under 50 concurrent users (TIER_DELIVERABLES §Performance).
//
// Run:
//   k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN=<token> scripts/k6/load-beneficiary.js
//
// Obtain AUTH_TOKEN (cookie value, not Bearer):
//   TOKEN=$(curl -si -X POST http://localhost:3000/api/auth/login \
//     -H 'Content-Type: application/json' \
//     -d '{"email":"admin@ga10.local","password":"Admin123!Admin"}' \
//     | grep -i 'set-cookie: zn45_token' \
//     | sed 's/.*zn45_token=\([^;]*\).*/\1/')
//   k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-beneficiary.js

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const p95Latency = new Trend('p95_beneficiary_ms', true);
const errorRate = new Rate('error_rate');

export const options = {
  scenarios: {
    steady_load: {
      executor: 'constant-vus',
      vus: 50,
      duration: '30s',
    },
  },
  thresholds: {
    // Primary gate: p95 ≤ 200 ms
    http_req_duration: ['p(95)<200'],
    // Secondary gate: < 1% errors
    error_rate: ['rate<0.01'],
    // All checks pass
    checks: ['rate>0.99'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    // Auth uses HttpOnly cookie (not Bearer). Pass the zn45_token cookie value via AUTH_TOKEN env.
    ...(AUTH_TOKEN ? { Cookie: `zn45_token=${AUTH_TOKEN}` } : {}),
  };

  // Paginated list — typical production query
  const res = http.get(`${BASE_URL}/api/beneficiaries?limit=25`, { headers });

  const ok = check(res, {
    'status 200': (r) => r.status === 200,
    'has rows array': (r) => {
      try { return Array.isArray(JSON.parse(r.body).rows); }
      catch { return false; }
    },
  });

  p95Latency.add(res.timings.duration);
  errorRate.add(!ok);

  sleep(0.1); // 100 ms think-time between requests per VU
}

export function handleSummary(data) {
  const p95 = data.metrics.http_req_duration?.values?.['p(95)'] ?? 'N/A';
  const rps = data.metrics.http_reqs?.values?.rate?.toFixed(1) ?? 'N/A';
  const errors = ((data.metrics.error_rate?.values?.rate ?? 0) * 100).toFixed(2);

  return {
    stdout: `
════════════════════════════════════════
  ga10 Load Test — GET /api/beneficiaries
════════════════════════════════════════
  VUs:          50 (constant, 30 s)
  Requests/s:   ${rps}
  p95 latency:  ${typeof p95 === 'number' ? p95.toFixed(1) + ' ms' : p95}  [gate: ≤ 200 ms]
  Error rate:   ${errors}%              [gate: < 1%]

  ${typeof p95 === 'number' && p95 <= 200 ? '✓ PASS — p95 within gate' : '✗ FAIL — p95 exceeds 200 ms gate'}
════════════════════════════════════════
`,
  };
}
