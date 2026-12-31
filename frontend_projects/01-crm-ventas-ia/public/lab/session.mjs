// Portable, deliberately user-controlled snapshots. No automatic browser storage.
export function serializeSession(id, raw, param, policy, state) {
  return JSON.stringify({ version: 1, id, raw, param, policy, state }, null, 2);
}
export function parseSession(text, id, processBatch, validateState) {
  if (typeof text !== "string" || text.length > 1600000)
    throw Error("Sesión demasiado grande.");
  let session;
  try { session = JSON.parse(text); }
  catch { throw Error("La sesión no es un JSON válido."); }
  if (!session || session.version !== 1 || session.id !== id ||
      typeof session.raw !== "string" || !Number.isInteger(session.param) ||
      !session.policy || typeof session.policy !== "object" || Array.isArray(session.policy))
    throw Error("Formato o aplicación de sesión incompatible.");
  const policy = id === "guardia" ? { alta: "60", media: "240", baja: "960" } : {};
  for (const [k, v] of Object.entries(session.policy)) {
    if (id !== "guardia" || !["alta", "media", "baja"].includes(k) ||
        typeof v !== "string" || !/^\d{1,7}$/.test(v) || +v === 0)
      throw Error("Política de sesión inválida.");
    policy[k] = v;
  }
  const result = processBatch(session.raw, session.param, policy);
  const state = validateState(session.state, result);
  return { raw: session.raw, param: session.param, policy, state, result };
}
export function readEntries(value, allowedIds, validateValue) {
  if (!Array.isArray(value) || value.length > allowedIds.size)
    throw Error("Estado de sesión inválido.");
  const entries = new Map();
  for (const pair of value) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        !allowedIds.has(pair[0]) || entries.has(pair[0]) || !validateValue(pair[1]))
      throw Error("Identificador o valor de sesión inválido.");
    entries.set(pair[0], pair[1]);
  }
  return [...entries];
}
