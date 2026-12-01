import { coalesceSystemMessages } from "../tools/chat-worker/src/messages.mjs";

const fails = [];
function ok(cond, msg) {
  if (cond) console.log("  ok ", msg);
  else {
    fails.push(msg);
    console.log("  FAIL", msg);
  }
}

const messy = [
  { role: "system", content: "sys A" },
  { role: "user", content: "hi" },
  { role: "assistant", content: "hello" },
  { role: "system", content: "post history" },
  { role: "user", content: "now?" },
];
const fixed = coalesceSystemMessages(messy);
ok(fixed.length === 4, "merged to four messages");
ok(fixed[0].role === "system" && fixed[0].content.includes("sys A") && fixed[0].content.includes("post history"), "system blocks joined");
ok(fixed.filter((m) => m.role === "system").length === 1, "only one system message");
let seenDialogue = false;
for (const m of fixed) {
  if (m.role !== "system") seenDialogue = true;
  ok(!(m.role === "system" && seenDialogue), "no system after dialogue");
}

if (fails.length) {
  console.log("worker_messages_test: FAILED", fails.length);
  process.exit(1);
}
console.log("worker_messages_test: ALL OK");