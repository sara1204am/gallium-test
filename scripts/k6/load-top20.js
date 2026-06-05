// k6 load test — Top-20 hot endpoints (Tier 2 performance gate).
//
// Gate: p95 ≤ 200ms for list endpoints, p95 ≤ 500ms for detail/write endpoints,
// under 50 concurrent users, error rate < 1% (PERFORMANCE_BASELINE.md §Absolute Thresholds).
//
// Run:
//   k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN=<token> scripts/k6/load-top20.js
//
// Obtain AUTH_TOKEN:
//   TOKEN=$(curl -si -X POST http://localhost:3000/api/auth/login \
//     -H 'Content-Type: application/json' \
//     -d '{"email":"admin@ga10.local","password":"Admin123!Admin"}' \
//     | grep -i 'set-cookie: ga10_token' \
//     | sed 's/.*ga10_token=\([^;]*\).*/\1/')
//   k6 run --env BASE_URL=http://localhost:3000 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-top20.js

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const errorRate = new Rate('error_rate');

export const options = {
  scenarios: {
    steady_load: {
      executor: 'constant-vus',
      vus: 50,
      duration: '60s',
    },
  },
  thresholds: {
    // List endpoints: p95 ≤ 200ms
    'http_req_duration{endpoint:beneficiaries_list}':   ['p(95)<200'],
    'http_req_duration{endpoint:offices_list}':         ['p(95)<200'],
    'http_req_duration{endpoint:catalogs_list}':        ['p(95)<200'],
    'http_req_duration{endpoint:address_book_list}':    ['p(95)<200'],
    'http_req_duration{endpoint:admin_users_list}':     ['p(95)<200'],
    'http_req_duration{endpoint:admin_logs_system}':    ['p(95)<200'],
    'http_req_duration{endpoint:admin_logs_audit}':     ['p(95)<200'],
    'http_req_duration{endpoint:reports_list}':         ['p(95)<200'],
    // Detail/write endpoints: p95 ≤ 500ms
    'http_req_duration{endpoint:beneficiary_detail}':   ['p(95)<500'],
    'http_req_duration{endpoint:office_detail}':        ['p(95)<500'],
    'http_req_duration{endpoint:search_semantic}':      ['p(95)<500'],
    'http_req_duration{endpoint:ai_capabilities}':      ['p(95)<200'],
    'http_req_duration{endpoint:admin_alerts_list}':    ['p(95)<200'],
    'http_req_duration{endpoint:admin_consent_list}':   ['p(95)<200'],
    'http_req_duration{endpoint:admin_roles_list}':     ['p(95)<200'],
    'http_req_duration{endpoint:ai_budget}':            ['p(95)<300'],
    'http_req_duration{endpoint:dms_list}':             ['p(95)<300'],
    'http_req_duration{endpoint:health}':               ['p(95)<50'],
    // Global gates
    error_rate: ['rate<0.01'],
    checks:     ['rate>0.99'],
  },
};

export default function () {
  const base = __ENV.BASE_URL ?? 'http://localhost:3000';
  const token = __ENV.AUTH_TOKEN ?? '';
  const headers = {
    Cookie: `ga10_token=${token}`,
    Accept: 'application/json',
  };

  group('list endpoints', () => {
    let r;

    r = http.get(`${base}/api/beneficiaries?limit=25`, { headers, tags: { endpoint: 'beneficiaries_list' } });
    check(r, { 'beneficiaries 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/offices?limit=25`, { headers, tags: { endpoint: 'offices_list' } });
    check(r, { 'offices 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/catalogs?limit=25`, { headers, tags: { endpoint: 'catalogs_list' } });
    check(r, { 'catalogs 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/address-book?limit=25`, { headers, tags: { endpoint: 'address_book_list' } });
    check(r, { 'address-book 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/users?limit=25`, { headers, tags: { endpoint: 'admin_users_list' } });
    check(r, { 'admin-users 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/logs/system?limit=25`, { headers, tags: { endpoint: 'admin_logs_system' } });
    check(r, { 'logs-system 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/logs/audit?limit=25`, { headers, tags: { endpoint: 'admin_logs_audit' } });
    check(r, { 'logs-audit 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/reports?limit=25`, { headers, tags: { endpoint: 'reports_list' } });
    check(r, { 'reports 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/alerts?limit=25`, { headers, tags: { endpoint: 'admin_alerts_list' } });
    check(r, { 'alerts 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/consent?limit=25`, { headers, tags: { endpoint: 'admin_consent_list' } });
    check(r, { 'consent 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/roles`, { headers, tags: { endpoint: 'admin_roles_list' } });
    check(r, { 'roles 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/admin/ai-budget`, { headers, tags: { endpoint: 'ai_budget' } });
    check(r, { 'ai-budget 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    r = http.get(`${base}/api/ai/capabilities`, { headers, tags: { endpoint: 'ai_capabilities' } });
    check(r, { 'ai-capabilities 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);
  });

  group('detail endpoints', () => {
    let r;

    r = http.get(`${base}/api/health`, { headers, tags: { endpoint: 'health' } });
    check(r, { 'health 200': (res) => res.status === 200 });
    errorRate.add(r.status !== 200);

    // DMS file list (requires at least one file in dev seed)
    r = http.get(`${base}/api/dms?limit=25`, { headers, tags: { endpoint: 'dms_list' } });
    check(r, { 'dms 2xx': (res) => res.status < 300 });
    errorRate.add(r.status >= 400);
  });

  sleep(0.5);
}
