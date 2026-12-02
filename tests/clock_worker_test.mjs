import { answerClock, isClockQuestion, resolveClientInstant } from "../tools/chat-worker/src/clock.mjs";

const fails = [];
function ok(cond, msg) {
  if (cond) console.log("  ok ", msg);
  else {
    fails.push(msg);
    console.log("  FAIL", msg);
  }
}

ok(isClockQuestion("现在几点了？"), "time question");
ok(isClockQuestion("现在几点"), "time without 了");
ok(!isClockQuestion("你好"), "greeting");

const client = { iso_local: "2026-12-02T08:05:00", unix: 1764636300, offset_minutes: 480 };
const ans = answerClock("现在几点了？", client, Date.parse("2026-12-02T00:00:00Z"));
ok(ans && ans.includes("08:05"), "uses client iso");
ok(ans && ans.includes("本地时钟"), "labels as device clock");
ok(!ans.includes("http"), "no links");

const noClient = answerClock("现在几点？", null, Date.parse("2026-12-02T00:05:00Z"));
ok(noClient && noClient.includes("UTC"), "without client_now explains utc fallback");

const inst = resolveClientInstant({ offset_minutes: 480 }, Date.parse("2026-12-02T00:00:00Z"));
ok(inst && inst.getHours() === 8, "offset applies to server ms");

if (fails.length) {
  console.log("clock_worker_test: FAILED", fails.length);
  process.exit(1);
}
console.log("clock_worker_test: ALL OK");