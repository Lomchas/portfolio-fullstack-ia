export function requireValue(condition, message) {
  if (!condition) throw new RangeError(message);
}
export function endpoint(solve) {
  return async function handle(request) {
    const options = {
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    };
    const fail = (error, status) =>
      Response.json({ error }, { status, ...options });
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
    )
      return fail("Usa application/json", 415);
    try {
      const stream = request.body?.getReader();
      if (!stream) return fail("Falta el cuerpo", 400);
      let size = 0,
        text = "";
      const decoder = new TextDecoder("utf-8", { fatal: true });
      for (;;) {
        const { value, done } = await stream.read();
        if (done) break;
        size += value.length;
        if (size > 196608) {
          await stream.cancel();
          return fail("Máximo 192 KiB", 413);
        }
        text += decoder.decode(value, { stream: true });
      }
      const result = solve(JSON.parse(text + decoder.decode()));
      return Response.json(result, options);
    } catch (e) {
      if (e instanceof RangeError) return fail(e.message, 422);
      if (e instanceof SyntaxError || e instanceof TypeError)
        return fail("JSON inválido", 400);
      return fail("Error de procesamiento", 500);
    }
  };
}
