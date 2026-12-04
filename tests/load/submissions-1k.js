import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * k6 load test simulating 1,000 concurrent users hitting /submissions/writing
 * Usage:
 *   API_URL=http://localhost:4000 JWT_TOKEN=<token> k6 run tests/load/submissions-1k.js
 */
export const options = {
  stages: [
    { duration: '30s', target: 250 },
    { duration: '1m', target: 1000 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.05'],
  },
};

const API_URL = __ENV.API_URL || 'http://localhost:4000';
const JWT_TOKEN = __ENV.JWT_TOKEN || '';

export default function () {
  if (!JWT_TOKEN) {
    const health = http.get(`${API_URL}/healthz`);
    check(health, { 'healthz 200': (r) => r.status === 200 });
    sleep(1);
    return;
  }

  const payload = JSON.stringify({
    taskType: 'WRITING_T2',
    testType: 'ACADEMIC',
    promptText: 'Discuss the advantages and disadvantages of online higher education.',
    essayText: 'Online university education allows students across Uzbekistan to learn flexibly. '.repeat(25),
    durationSeconds: 900,
    feedbackLanguage: 'uz',
  });

  const res = http.post(`${API_URL}/submissions/writing`, payload, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${JWT_TOKEN}`,
    },
  });

  check(res, {
    'queued (202) or quota/rate limited (403/429)': (r) =>
      r.status === 202 || r.status === 403 || r.status === 429,
  });

  sleep(1);
}
