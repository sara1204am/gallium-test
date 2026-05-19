// k6 WebSocket load test — WS round-trip latency gate
//
// Gate: p95 ≤ 200 ms for round-trip message under 50 concurrent users (TIER3_PLAN §Wave 8).
//
// Run:
//   k6 run --env BASE_URL=ws://localhost:3000 --env AUTH_TOKEN=<token> scripts/k6/load-ws.js
//
// Obtain AUTH_TOKEN:
//   TOKEN=$(curl -si -X POST http://localhost:3000/api/auth/login \
//     -H 'Content-Type: application/json' \
//     -d '{"email":"admin@ga10.local","password":"Admin123!Admin"}' \
//     | grep -i 'set-cookie: zn45_token' \
//     | sed 's/.*zn45_token=\([^;]*\).*/\1/')
//   k6 run --env BASE_URL=ws://localhost:3000 --env AUTH_TOKEN="$TOKEN" scripts/k6/load-ws.js

import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const p95RoundTrip = new Trend('p95_ws_round_trip_ms', true);
const errorRate = new Rate('ws_error_rate');

export const options = {
  scenarios: {
    steady_load: {
      executor: 'constant-vus',
      vus: 50,
      duration: '30s',
    },
  },
  thresholds: {
    // Primary gate: p95 ≤ 200 ms round-trip
    'p95_ws_round_trip_ms': ['p(95)<200'],
    // Secondary gate: < 1% errors
    'ws_error_rate': ['rate<0.01'],
    // All checks pass
    'checks': ['rate>0.99'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'ws://localhost:3000';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

export default function () {
  const url = new URL(BASE_URL);
  const wsUrl = `${url.protocol}//${url.host}/api/ws?token=${AUTH_TOKEN}`;

  const res = ws.connect(wsUrl, { tags: { name: 'WSConnection' } }, function (socket) {
    let roundTripOk = false;

    socket.on('open', function () {
      const startTime = Date.now();

      // Send ping message
      socket.send(JSON.stringify({ type: 'ping', timestamp: startTime }));
    });

    socket.on('message', function (data) {
      try {
        const msg = JSON.parse(data);

        if (msg.type === 'pong') {
          const endTime = Date.now();
          const roundTrip = endTime - msg.timestamp;

          p95RoundTrip.add(roundTrip);
          roundTripOk = true;

          // Verify latency is within gate
          check(roundTrip, {
            'round-trip < 200ms': (latency) => latency < 200,
          });

          socket.close();
        }
      } catch (e) {
        errorRate.add(1);
      }
    });

    socket.on('error', function (e) {
      errorRate.add(1);
    });

    socket.on('close', function () {
      if (!roundTripOk) {
        errorRate.add(1);
      }
    });

    // Timeout after 5 seconds
    socket.setTimeout(() => {
      socket.close();
    }, 5000);
  });

  check(res, { 'status 101': (r) => r && r.status === 101 });

  sleep(0.5);
}

export function handleSummary(data) {
  const p95 = data.metrics.p95_ws_round_trip_ms?.values?.['p(95)'] ?? 'N/A';
  const errors = ((data.metrics.ws_error_rate?.values?.rate ?? 0) * 100).toFixed(2);

  return {
    stdout: `
════════════════════════════════════════
  ga10 WebSocket Load Test
════════════════════════════════════════
  VUs:               50 (constant, 30 s)
  p95 round-trip:    ${typeof p95 === 'number' ? p95.toFixed(1) + ' ms' : p95}  [gate: ≤ 200 ms]
  Error rate:        ${errors}%              [gate: < 1%]

  ${typeof p95 === 'number' && p95 <= 200 ? '✓ PASS — WS round-trip within gate' : '✗ FAIL — WS round-trip exceeds 200 ms gate'}
════════════════════════════════════════
`,
  };
}
