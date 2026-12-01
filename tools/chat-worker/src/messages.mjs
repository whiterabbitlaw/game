/** Workers AI Qwen: all system roles must be one leading block. */

export function coalesceSystemMessages(messages) {
  const systemParts = [];
  const rest = [];
  for (const m of messages) {
    if (!m || m.content == null || String(m.content).trim() === "") continue;
    const role = m.role === "assistant" || m.role === "system" || m.role === "user" ? m.role : "user";
    if (role === "system") systemParts.push(String(m.content));
    else rest.push({ role, content: String(m.content) });
  }
  const out = [];
  if (systemParts.length) out.push({ role: "system", content: systemParts.join("\n\n") });
  return out.concat(rest);
}