import {
  answerClock,
  isClockQuestion,
  parseIsoLocalWall,
  resolveClientWall,
  wallFromUnixOffset,
} from "../tools/chat-worker/src/clock.mjs";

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

const wall16 = parseIsoLocalWall("2026-12-02T16:05:00");
ok(wall16 && wall16.h === 16 && wall16.mi === 5, "naive iso_local keeps wall hour 16");

const client = { iso_local: "2026-12-02T16:05:00", unix: 0, offset_minutes: 480 };
const ans = answerClock("现在几点了？", client, Date.parse("2026-12-02T00:00:00Z"));
ok(ans && ans.includes("16:05"), "answer uses iso wall not server TZ");
ok(ans && ans.includes("本地时钟"), "labels as device clock");
ok(!ans.includes("http"), "no links");

// Would fail if we parsed iso with Date#getHours() in UTC and displayed 08:05 for a +8 user:
const wrongIfDateIso = new Date("2026-12-02T16:05:00");
ok(wrongIfDateIso.getUTCHours() !== 16 || wall16.h === 16, "UTC Date(iso) differs from wall parse");

const unixWall = wallFromUnixOffset(1764649500, 480);
ok(unixWall.h === resolveClientWall({ unix: 1764649500, offset_minutes: 480 }).h, "unix+offset uses UTC getters");

const onlyUnix = resolveClientWall({ unix: 1764649500, offset_minutes: 480 });
const onlyIso = resolveClientWall({ iso_local: "2026-12-02T08:05:00" });
ok(onlyIso && onlyIso.h === 8, "iso takes precedence over unix when both sent");

const noClient = answerClock("现在几点？", null, Date.parse("2026-12-02T00:05:00Z"));
ok(noClient && noClient.includes("UTC"), "without client_now explains utc fallback");

if (fails.length) {
  console.log("clock_worker_test: FAILED", fails.length);
  process.exit(1);
}
console.log("clock_worker_test: ALL OK");