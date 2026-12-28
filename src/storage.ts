import { isAppState, normalizeAppState } from "./game";
import type { AppState } from "./types";

const LOCAL_KEY = "munchkin-counter:v1";
const TABLE_KEY = "munchkin-counter:table";

export function loadLocal(): AppState | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAppState(parsed) ? normalizeAppState(parsed) : null;
  } catch {
    return null;
  }
}

export function saveLocal(state: AppState): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  localStorage.setItem(TABLE_KEY, state.tableId);
}

export function loadTableId(): string | null {
  return localStorage.getItem(TABLE_KEY);
}

export async function fetchRemote(tableId: string): Promise<AppState | null> {
  try {
    const response = await fetch(`/api/table/${tableId}`, { cache: "no-store" });
    if (!response.ok) return null;
    const parsed: unknown = await response.json();
    return isAppState(parsed) ? normalizeAppState(parsed) : null;
  } catch {
    return null;
  }
}

export async function pushRemote(state: AppState): Promise<boolean> {
  try {
    const response = await fetch(`/api/table/${state.tableId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!response.ok) return false;
    const parsed: unknown = await response.json();
    return Boolean(parsed && typeof parsed === "object" && (parsed as { ok?: boolean }).ok);
  } catch {
    return false;
  }
}

export function pickNewer(local: AppState | null, remote: AppState | null): AppState | null {
  if (!local) return remote;
  if (!remote) return local;
  return remote.updatedAt > local.updatedAt ? remote : local;
}
