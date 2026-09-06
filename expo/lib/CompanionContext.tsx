import AsyncStorage from "@react-native-async-storage/async-storage";
import createContextHook from "@nkzw/create-context-hook";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";

import type { CompanionHealth, ServerConfig, StateIndexEntry } from "@/lib/companion";
import { fetchHealth, fetchStateIndex } from "@/lib/companion";

const STORAGE_KEY = "aun.companion.server.v1";

/**
 * Companion connection state — server config persisted in AsyncStorage,
 * health + project index polled with React Query. Honest by design: exposes
 * error strings and data age instead of hiding failures.
 */
export const [CompanionProvider, useCompanion] = createContextHook(() => {
  const [config, setConfig] = useState<ServerConfig>({ url: "", token: "" });
  const [loaded, setLoaded] = useState<boolean>(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    let dead = false;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (dead || !raw) return;
        const parsed = JSON.parse(raw) as Partial<ServerConfig>;
        setConfig({ url: typeof parsed.url === "string" ? parsed.url : "", token: typeof parsed.token === "string" ? parsed.token : "" });
      })
      .catch((err) => console.log("[companion] failed to load saved server", err))
      .finally(() => {
        if (!dead) setLoaded(true);
      });
    return () => {
      dead = true;
    };
  }, []);

  const saveConfig = useCallback(
    async (next: ServerConfig) => {
      setConfig(next);
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.log("[companion] failed to persist server config", err);
      }
      await queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const configured = config.url.trim().length > 0 && config.token.trim().length > 0;

  const healthQuery = useQuery<CompanionHealth, Error>({
    queryKey: ["companion-health", config.url, config.token],
    queryFn: () => fetchHealth(config),
    enabled: loaded && configured,
    refetchInterval: 15_000,
    retry: 1,
  });

  const projectsQuery = useQuery<StateIndexEntry[], Error>({
    queryKey: ["companion-projects", config.url, config.token],
    queryFn: () => fetchStateIndex(config),
    enabled: loaded && configured,
    refetchInterval: 20_000,
    retry: 1,
  });

  return {
    config,
    configured,
    loaded,
    saveConfig,
    health: healthQuery.data ?? null,
    healthError: healthQuery.error?.message ?? null,
    healthUpdatedAt: healthQuery.dataUpdatedAt,
    healthLoading: healthQuery.isLoading,
    projects: projectsQuery.data ?? [],
    projectsError: projectsQuery.error?.message ?? null,
    projectsUpdatedAt: projectsQuery.dataUpdatedAt,
    refetchAll: () => queryClient.invalidateQueries(),
  };
});
