import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Brain, FileCode2, History, Lock, Smartphone, Star } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

import Colors from "@/constants/colors";
import type { CheckpointStore, ProjectMemory, ProjectSnapshot } from "@/lib/companion";
import { ageOf, pullState, shortId } from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";

const P = Colors.palette;

const SECTION_LABELS: Record<string, string> = {
  purpose: "Purpose",
  architecture: "Architecture",
  dependencies: "Dependencies",
  files: "Important files",
  services: "Services & APIs",
  features: "Completed features",
  pending: "Pending work",
  bugs: "Bugs (known/resolved)",
  constraints: "Constraints",
  decisions: "Decisions",
  protected: "Protected areas",
};

const KIND_META: Record<string, { label: string; color: string }> = {
  "pre-build": { label: "PRE", color: P.textDim },
  "post-build": { label: "BUILD", color: P.primary },
  rollback: { label: "ROLLBACK", color: P.warning },
};

/**
 * Read-only project detail (Part 9): the SAME memory + checkpoint stores the
 * studio synced to your server — viewing only, mutations stay in the studio.
 */
export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = typeof id === "string" ? id : "";
  const { configured, config } = useCompanion();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"app" | "memory" | "checkpoints">("app");
  const [showFiles, setShowFiles] = useState<boolean>(false);

  const appQuery = useQuery<{ data: ProjectSnapshot; updatedAt: number } | null, Error>({
    queryKey: ["project-app", config.url, projectId],
    enabled: configured && projectId.length > 0,
    refetchInterval: 20_000,
    queryFn: () => pullState<ProjectSnapshot>(config, projectId, "project"),
  });

  const memoryQuery = useQuery<{ data: ProjectMemory; updatedAt: number } | null, Error>({
    queryKey: ["memory", config.url, projectId],
    enabled: configured && projectId.length > 0,
    refetchInterval: 20_000,
    queryFn: () => pullState<ProjectMemory>(config, projectId, "memory"),
  });

  const checkpointsQuery = useQuery<{ data: CheckpointStore; updatedAt: number } | null, Error>({
    queryKey: ["checkpoints", config.url, projectId],
    enabled: configured && projectId.length > 0,
    refetchInterval: 20_000,
    queryFn: () => pullState<CheckpointStore>(config, projectId, "checkpoints"),
  });

  const memory = memoryQuery.data?.data ?? null;
  const cpStore = checkpointsQuery.data?.data ?? null;
  const app = appQuery.data?.data ?? null;
  const refreshing = memoryQuery.isFetching || checkpointsQuery.isFetching || appQuery.isFetching;

  const bySection = new Map<string, ProjectMemory["entries"]>();
  for (const e of memory?.entries ?? []) {
    const list = bySection.get(e.section) ?? [];
    list.push(e);
    bySection.set(e.section, list);
  }

  return (
    <>
      <Stack.Screen options={{ title: app?.name ?? shortId(projectId) }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void queryClient.invalidateQueries({ queryKey: ["memory"] });
              void queryClient.invalidateQueries({ queryKey: ["checkpoints"] });
              void queryClient.invalidateQueries({ queryKey: ["project-app"] });
            }}
            tintColor={P.primary}
          />
        }
      >
        {/* Tab switch */}
        <View style={styles.tabRow}>
          <Pressable onPress={() => setTab("app")} style={[styles.tabBtn, tab === "app" && styles.tabActive]} testID="tab-app">
            <Smartphone color={tab === "app" ? P.primary : P.textDim} size={15} />
            <Text style={[styles.tabText, tab === "app" && { color: P.primary }]}>App</Text>
          </Pressable>
          <Pressable onPress={() => setTab("memory")} style={[styles.tabBtn, tab === "memory" && styles.tabActive]} testID="tab-memory">
            <Brain color={tab === "memory" ? P.primary : P.textDim} size={15} />
            <Text style={[styles.tabText, tab === "memory" && { color: P.primary }]}>
              Memory {memory ? `v${memory.version}` : ""}
            </Text>
          </Pressable>
          <Pressable onPress={() => setTab("checkpoints")} style={[styles.tabBtn, tab === "checkpoints" && styles.tabActive]} testID="tab-checkpoints">
            <History color={tab === "checkpoints" ? P.primary : P.textDim} size={15} />
            <Text style={[styles.tabText, tab === "checkpoints" && { color: P.primary }]}>
              Checkpoints {cpStore ? `(${cpStore.checkpoints.length})` : ""}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.readOnlyNote}>Read-only — edits, locks, and rollbacks happen in the studio.</Text>

        {tab === "app" ? (
          <>
            {appQuery.error && <Text style={styles.errText}>{appQuery.error.message}</Text>}
            {!appQuery.isLoading && !app && (
              <Text style={styles.dimText}>
                No app synced yet. Open this project in the studio on your PC (with the companion connected, v5) — the app syncs here
                automatically within seconds.
              </Text>
            )}
            {app && (
              <>
                <Text style={styles.ageText}>
                  synced {ageOf(appQuery.data?.updatedAt ?? 0)} · {app.fileCount} file(s)
                </Text>
                <View style={styles.previewShell}>
                  <WebView
                    originWhitelist={["*"]}
                    source={{ html: app.html }}
                    style={styles.webview}
                    javaScriptEnabled
                    domStorageEnabled
                    setSupportMultipleWindows={false}
                  />
                </View>
                <Pressable onPress={() => setShowFiles((s) => !s)} style={styles.filesToggle} testID="toggle-files">
                  <FileCode2 color={P.textDim} size={13} />
                  <Text style={styles.dimText}>
                    {showFiles ? "Hide" : "Show"} files ({app.filePaths.length})
                  </Text>
                </Pressable>
                {showFiles && (
                  <View style={styles.card}>
                    {app.filePaths.map((p) => (
                      <Text key={p} style={styles.fileLine}>
                        {p}
                      </Text>
                    ))}
                  </View>
                )}
              </>
            )}
          </>
        ) : tab === "memory" ? (
          <>
            {memoryQuery.error && <Text style={styles.errText}>{memoryQuery.error.message}</Text>}
            {!memoryQuery.isLoading && !memory && <Text style={styles.dimText}>No memory synced for this project yet.</Text>}
            {memory && (
              <>
                <Text style={styles.ageText}>
                  synced {ageOf(memoryQuery.data?.updatedAt ?? 0)} · {memory.entries.length} entr(ies) · {memory.conflicts.length} open conflict(s)
                </Text>
                {memory.conflicts.length > 0 && (
                  <View style={[styles.card, { borderColor: "rgba(251,191,36,0.4)" }]}>
                    <Text style={[styles.dimText, { color: P.warning }]}>
                      {memory.conflicts.length} locked-entry conflict(s) await resolution in the studio — shown here so nothing is hidden.
                    </Text>
                  </View>
                )}
                {Object.keys(SECTION_LABELS)
                  .filter((s) => (bySection.get(s) ?? []).length > 0)
                  .map((section) => (
                    <View key={section} style={styles.card}>
                      <Text style={styles.sectionHeader}>{SECTION_LABELS[section]}</Text>
                      {(bySection.get(section) ?? []).map((e) => (
                        <View key={e.id} style={styles.entryRow}>
                          {e.locked && <Lock color={P.warning} size={11} />}
                          <Text style={styles.entryText}>
                            {e.text}
                            {e.auto && e.source?.buildId ? <Text style={styles.entrySrc}>  ← build {shortId(e.source.buildId)}</Text> : null}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
              </>
            )}
          </>
        ) : (
          <>
            {checkpointsQuery.error && <Text style={styles.errText}>{checkpointsQuery.error.message}</Text>}
            {!checkpointsQuery.isLoading && !cpStore && <Text style={styles.dimText}>No checkpoints synced for this project yet.</Text>}
            {cpStore && (
              <>
                <Text style={styles.ageText}>synced {ageOf(checkpointsQuery.data?.updatedAt ?? 0)}</Text>
                {[...cpStore.checkpoints].reverse().map((c) => {
                  const meta = KIND_META[c.kind] ?? KIND_META["post-build"];
                  return (
                    <View key={c.id} style={styles.card} testID={`cp-${c.seq}`}>
                      <View style={styles.rowCenter}>
                        <Text style={styles.seqText}>#{c.seq}</Text>
                        <Text style={[styles.kindBadge, { color: meta.color }]}>{meta.label}</Text>
                        {c.stable && <Star color={P.warning} size={12} />}
                        <Text style={styles.ageText}>{ageOf(c.createdAt)}</Text>
                      </View>
                      <Text style={styles.entryText} numberOfLines={2}>
                        {c.label}
                      </Text>
                      <Text style={styles.metaLine}>
                        {c.fileCount} file(s)
                        {typeof c.memoryVersion === "number" ? ` · memory v${c.memoryVersion}` : ""}
                        {c.provider ? ` · ${c.provider}` : ""}
                      </Text>
                    </View>
                  );
                })}
              </>
            )}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, gap: 10 },
  tabRow: { flexDirection: "row" as const, gap: 8 },
  tabBtn: { flexDirection: "row" as const, alignItems: "center", gap: 6, borderColor: P.border, borderWidth: 1, borderRadius: 11, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: P.card, minHeight: 40 },
  tabActive: { borderColor: "rgba(34,211,238,0.5)", backgroundColor: "rgba(34,211,238,0.08)" },
  tabText: { color: P.textDim, fontSize: 13, fontWeight: "700" as const },
  readOnlyNote: { color: "#4A5A78", fontSize: 11 },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  sectionHeader: { color: P.accent, fontSize: 11, fontWeight: "800" as const, textTransform: "uppercase" as const, letterSpacing: 0.8 },
  entryRow: { flexDirection: "row" as const, alignItems: "flex-start", gap: 6 },
  entryText: { color: P.text, fontSize: 12.5, lineHeight: 18, flex: 1 },
  entrySrc: { color: "#5A6C8C", fontSize: 10.5 },
  rowCenter: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  seqText: { color: P.text, fontSize: 12.5, fontWeight: "800" as const, fontFamily: "monospace" as const },
  kindBadge: { fontSize: 9.5, fontWeight: "800" as const },
  metaLine: { color: P.textDim, fontSize: 11, fontFamily: "monospace" as const },
  dimText: { color: P.textDim, fontSize: 12.5 },
  errText: { color: P.danger, fontSize: 12 },
  ageText: { color: "#5A6C8C", fontSize: 10.5, marginLeft: "auto" as const },
  previewShell: {
    height: 520,
    borderRadius: 14,
    overflow: "hidden" as const,
    borderColor: P.border,
    borderWidth: 1,
    backgroundColor: "#0a0b14",
  },
  webview: { flex: 1, backgroundColor: "#0a0b14" },
  filesToggle: { flexDirection: "row" as const, alignItems: "center", gap: 6, paddingVertical: 6, minHeight: 32 },
  fileLine: { color: P.text, fontSize: 11.5, fontFamily: "monospace" as const },
});
