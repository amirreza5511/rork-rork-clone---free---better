import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListPlus, Loader2, Send } from "lucide-react-native";
import React, { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import Colors from "@/constants/colors";
import type { PromptQueue, QueueItem } from "@/lib/companion";
import { ageOf, appendQueuePrompt, pullState, pushState, shortId } from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";

const P = Colors.palette;

const STATUS_COLOR: Record<QueueItem["status"], string> = {
  waiting: P.textDim,
  running: P.primary,
  completed: P.success,
  failed: P.danger,
  paused: P.warning,
  cancelled: "#5A6C8C",
};

/**
 * Prompt Queue — read the live queue of any synced project and push new
 * prompts to it. The web studio's scheduler picks them up on its next sync;
 * the phone never runs builds itself (honest: it says exactly that).
 */
export default function QueueScreen() {
  const { configured, projects, config } = useCompanion();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<string>("");

  const projectId = selectedId || projects[0]?.id || "";

  const queueQuery = useQuery<{ data: PromptQueue; updatedAt: number } | null, Error>({
    queryKey: ["queue", config.url, projectId],
    enabled: configured && projectId.length > 0,
    refetchInterval: 10_000,
    queryFn: () => pullState<PromptQueue>(config, projectId, "queue"),
  });

  const addPrompt = useMutation<string, Error, string>({
    mutationFn: async (prompt) => {
      const fresh = await pullState<PromptQueue>(config, projectId, "queue");
      const base: PromptQueue = fresh?.data ?? { items: [], running: false, stopOnFailure: false, selectedOnly: null };
      const next = appendQueuePrompt(base, prompt);
      const res = await pushState(config, projectId, "queue", next);
      if (res === "server-newer") throw new Error("the studio pushed newer queue state — try again");
      return "Prompt queued — the studio picks it up on its next sync (the phone never builds)";
    },
    onSuccess: (msg) => {
      setDraft("");
      Alert.alert("Queued", msg);
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
    },
    onError: (err) => Alert.alert("Not queued", err.message),
  });

  if (!configured) {
    return (
      <View style={styles.emptyWrap}>
        <ListPlus color={P.textDim} size={40} />
        <Text style={styles.emptyText}>Connect to your companion server first (Connect tab).</Text>
      </View>
    );
  }

  const env = queueQuery.data ?? null;
  const items = env?.data.items ?? [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={queueQuery.isFetching} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["queue"] })} tintColor={P.primary} />}
    >
      {/* Project picker */}
      <View style={styles.pickerRow}>
        {projects.slice(0, 10).map((p) => (
          <Pressable key={p.id} onPress={() => setSelectedId(p.id)} style={[styles.pickerChip, projectId === p.id && styles.pickerChipActive]} testID={`pick-${p.id}`}>
            <Text style={[styles.pickerText, projectId === p.id && { color: P.primary }]}>{shortId(p.id)}</Text>
          </Pressable>
        ))}
        {projects.length === 0 && <Text style={styles.dimText}>No synced projects yet.</Text>}
      </View>

      {/* Add prompt */}
      {projectId.length > 0 && (
        <View style={styles.card}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Queue a build prompt for this project…"
            placeholderTextColor="#4A5A78"
            multiline
            style={styles.input}
            testID="queue-input"
          />
          <Pressable
            disabled={!draft.trim() || addPrompt.isPending}
            onPress={() => addPrompt.mutate(draft.trim())}
            style={[styles.sendBtn, (!draft.trim() || addPrompt.isPending) && { opacity: 0.4 }]}
            testID="queue-send"
          >
            {addPrompt.isPending ? <Loader2 color={P.primary} size={15} /> : <Send color={P.primary} size={15} />}
            <Text style={styles.sendText}>Queue prompt</Text>
          </Pressable>
        </View>
      )}

      {/* Queue items */}
      {queueQuery.error && <Text style={styles.errText}>{queueQuery.error.message}</Text>}
      {env && (
        <Text style={styles.ageText}>
          queue synced {ageOf(env.updatedAt)} · engine {env.data.running ? "RUNNING" : "paused"} · {items.length} item(s)
        </Text>
      )}
      {!queueQuery.isLoading && projectId.length > 0 && items.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.dimText}>This project's queue is empty.</Text>
        </View>
      )}
      {[...items].reverse().slice(0, 30).map((item) => (
        <View key={item.id} style={styles.card} testID={`queue-item-${item.id}`}>
          <View style={styles.rowCenter}>
            <View style={[styles.dot, { backgroundColor: STATUS_COLOR[item.status] }]} />
            <Text style={[styles.statusText, { color: STATUS_COLOR[item.status] }]}>{item.status.toUpperCase()}</Text>
            {item.recovering && <Text style={[styles.statusText, { color: P.warning }]}>· checking server verdict…</Text>}
            <Text style={styles.ageText}>{ageOf(item.finishedAt ?? item.startedAt ?? item.createdAt)}</Text>
          </View>
          <Text style={styles.promptText} numberOfLines={2}>
            {item.prompt}
          </Text>
          {item.error && (
            <Text style={styles.errText} numberOfLines={2}>
              {item.error}
            </Text>
          )}
        </View>
      ))}
      <Text style={styles.footnote}>
        Prompts you queue here run in the studio's browser session — one at a time, honest verdicts. If the studio is closed, they wait as “waiting”.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, gap: 10 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: P.background, padding: 28, gap: 10 },
  emptyText: { color: P.textDim, fontSize: 13, textAlign: "center" as const },
  pickerRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
  pickerChip: { borderColor: P.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: P.card },
  pickerChipActive: { borderColor: "rgba(34,211,238,0.5)", backgroundColor: "rgba(34,211,238,0.08)" },
  pickerText: { color: P.textDim, fontSize: 11.5, fontFamily: "monospace" as const },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  input: { color: P.text, fontSize: 13.5, minHeight: 60, textAlignVertical: "top" as const },
  sendBtn: { flexDirection: "row" as const, alignItems: "center", justifyContent: "center", gap: 6, borderColor: "rgba(34,211,238,0.45)", borderWidth: 1, backgroundColor: "rgba(34,211,238,0.10)", borderRadius: 11, paddingVertical: 9, minHeight: 40 },
  sendText: { color: P.primary, fontSize: 13, fontWeight: "700" as const },
  rowCenter: { flexDirection: "row" as const, alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 10, fontWeight: "800" as const },
  promptText: { color: P.text, fontSize: 13, lineHeight: 18 },
  dimText: { color: P.textDim, fontSize: 12 },
  errText: { color: P.danger, fontSize: 11.5 },
  ageText: { color: "#5A6C8C", fontSize: 10.5, marginLeft: "auto" as const },
  footnote: { color: "#4A5A78", fontSize: 11, lineHeight: 16, marginTop: 8 },
});
