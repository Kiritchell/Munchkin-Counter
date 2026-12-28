interface Env {
  TABLES: KVNamespace;
  ASSETS: Fetcher;
}

const TABLE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 200_000;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validPayload(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.updatedAt !== "number") return false;
  if (typeof value.tableId !== "string" || !TABLE_ID.test(value.tableId)) return false;
  if (!isRecord(value.game) || !Array.isArray(value.game.players)) return false;
  if (!Array.isArray(value.history)) return false;
  return true;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true });
    }

    const match = url.pathname.match(/^\/api\/table\/([^/]+)$/);
    if (!match) {
      return json({ error: "Not found" }, 404);
    }

    const tableId = decodeURIComponent(match[1] ?? "");
    if (!TABLE_ID.test(tableId)) {
      return json({ error: "Invalid table id" }, 400);
    }

    if (request.method === "GET") {
      const stored = await env.TABLES.get(`table:${tableId}`, { cacheTtl: 30 });
      if (!stored) return json({ error: "Not found" }, 404);
      return new Response(stored, {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    }

    if (request.method === "PUT") {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) {
        return json({ error: "Payload too large" }, 413);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return json({ error: "Invalid JSON" }, 400);
      }

      if (!validPayload(parsed) || (parsed as { tableId: string }).tableId !== tableId) {
        return json({ error: "Invalid payload" }, 400);
      }

      try {
        await env.TABLES.put(`table:${tableId}`, raw);
      } catch (error) {
        const message = error instanceof Error ? error.message : "KV write failed";
        if (message.includes("429")) {
          return json({ error: "Too many writes" }, 429);
        }
        throw error;
      }

      return json({ ok: true, updatedAt: (parsed as { updatedAt: number }).updatedAt });
    }

    return json({ error: "Method not allowed" }, 405);
  },
};
