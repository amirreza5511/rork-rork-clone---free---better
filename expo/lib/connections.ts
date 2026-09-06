/**
 * Connection settings (GitHub), phone mirror of web/src/lib/connections.ts.
 * AsyncStorage-based, same shape/keys philosophy as buildMemory.ts — this is
 * the second hosting destination's credentials store (companion server is
 * the first, already handled by CompanionContext.tsx).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "aun.connections.v1";

export interface Connections {
  githubToken: string;
  githubUser: string;
}

const EMPTY: Connections = { githubToken: "", githubUser: "" };

export async function loadConnections(): Promise<Connections> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<Connections>) };
  } catch {
    return { ...EMPTY };
  }
}

export async function saveConnections(conns: Connections): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(conns));
  } catch (err) {
    console.log("[connections] persist failed", err);
  }
}
