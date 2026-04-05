import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

// Custom metrics
const uploadErrors = new Counter("upload_errors");
const uploadSuccess = new Counter("upload_success");
const uploadDuration = new Trend("upload_duration_ms");
const successRate = new Rate("success_rate");

export const options = {
  scenarios: {
    chunk_uploads: {
      executor: "constant-arrival-rate",
      rate: 5000,           // 5,000 req/s
      timeUnit: "1s",
      duration: "1m",       // → 300K requests in 60s
      preAllocatedVUs: 500,
      maxVUs: 1000,
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<500", "p(99)<1000"],
    success_rate: ["rate>0.99"],
    upload_errors: ["count<1000"],
  },
};

// Each VU gets its own session to simulate real users
const sessions = new Map();

export function setup() {
  // Pre-create sessions for load test
  const sessionIds = [];
  for (let i = 0; i < 100; i++) {
    const res = http.post(
      "http://localhost:3000/api/recordings/start",
      JSON.stringify({ title: `Load Test Recording ${i}` }),
      { headers: { "Content-Type": "application/json" } }
    );
    if (res.status === 200) {
      const body = JSON.parse(res.body);
      sessionIds.push(body.sessionId);
    }
  }
  console.log(`Created ${sessionIds.length} test sessions`);
  return { sessionIds };
}

export default function (data) {
  const sessionIds = data.sessionIds;
  const sessionId = sessionIds[__VU % sessionIds.length];
  const chunkIndex = __ITER;

  // Create a 1KB dummy audio chunk
  const chunkData = new Uint8Array(1024).fill(0x78); // 'x' * 1024

  const formData = {
    file: http.file(chunkData, `chunk-${__VU}-${__ITER}.webm`, "audio/webm"),
    sessionId: sessionId,
    chunkIndex: String(chunkIndex),
  };

  const startTime = Date.now();
  const res = http.post("http://localhost:3000/api/chunks/upload", formData);
  const duration = Date.now() - startTime;

  uploadDuration.add(duration);

  const ok = check(res, {
    "status 200": (r) => r.status === 200,
    "has chunkId": (r) => {
      try {
        return JSON.parse(r.body).chunkId !== undefined;
      } catch {
        return false;
      }
    },
    "response time < 500ms": () => duration < 500,
  });

  if (ok) {
    uploadSuccess.add(1);
    successRate.add(true);
  } else {
    uploadErrors.add(1);
    successRate.add(false);
    console.error(`Upload failed: ${res.status} - ${res.body}`);
  }
}

export function teardown(data) {
  console.log("Load test complete. Check results above.");
  console.log("Validate: every ack in DB has a matching chunk in bucket.");
  console.log("Run reconcile endpoint to check consistency:");
  data.sessionIds.slice(0, 5).forEach((id) => {
    const res = http.get(`http://localhost:3000/api/reconcile/${id}`);
    console.log(`Session ${id}: ${res.body}`);
  });
}
