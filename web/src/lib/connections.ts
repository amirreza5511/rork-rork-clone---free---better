/** Connection settings (GitHub, Supabase) persisted locally. */

const STORAGE_KEY = "aun.connections.v1";

export interface Connections {
  githubToken: string;
  githubUser: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const EMPTY: Connections = {
  githubToken: "",
  githubUser: "",
  supabaseUrl: "",
  supabaseAnonKey: "",
};

export function loadConnections(): Connections {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<Connections>) };
  } catch {
    return { ...EMPTY };
  }
}

export function saveConnections(conns: Connections): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conns));
  } catch (err) {
    console.error("[connections] persist failed", err);
  }
}
