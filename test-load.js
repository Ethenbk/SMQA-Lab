import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 50 }, // Ramp-up: 0 -> 50 VUs over 15s
    { duration: '30s', target: 50 }, // Steady Load: hold 50 VUs for 30s
    { duration: '15s', target: 0 },  // Ramp-down: 50 -> 0 VUs over 15s
  ],
  thresholds: {
    http_req_duration: ['p(95)<250'], // 95% of requests must finish under 250ms
    http_req_failed: ['rate<0.02'],   // Request failure rate must stay below 2%
  },
};

export default function () {
  const res = http.get('http://localhost:3030/games');

  check(res, {
    'status is 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
