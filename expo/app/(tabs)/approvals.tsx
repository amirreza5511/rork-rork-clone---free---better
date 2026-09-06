import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Check, FlaskConical, X } from "lucide-react-native";
import React from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import Colors from "@/constants/colors";
import type { EvolutionBundle, TaskGraph } from "@/lib/companion";
import {
  ageOf,
  approveTaskInGraph,
  decideEvolutionInBundle,
  pullState,
  pushState,
  rejectTaskInGraph,
  shortId,
} from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";

const P = Colors.palette;

interface PendingMerge {
  projectId: string;
  graph: TaskGraph;
  taskId: string;
  role: string;
  objective: string;
  reason: string;
  files: string[];
}

interface PendingEvolution {
  projectId: string;
  bundle: EvolutionBundle;
  updatedAt: number;
}

interface ApprovalsData {
  merges: PendingMerge[];
  evolutions: PendingEvolution[];
}

/**
 * Approvals — approve/reject agent merges and self-improvement candidates from
 * the phone. Decisions are pushed with newer-wins; if the browser pushed
 * fresher state meanwhile, the push is refused and re-pulled — never clobbered.
 */
export default function ApprovalsScreen() {
  const { configured, projects, config } = useCompanion();
  const queryClient = useQueryClient();

  const pending = useQuery<ApprovalsData, Error>({
    queryKey: ["approvals", config.url, projects.map((p) => `${p.id}:${p.updatedAt}`).join(",")],
    enabled: configured && projects.length > 0,
    refetchInterval: 15_000,
    queryFn: async () => {
      const merges: PendingMerge[] = [];
      const evolutions: PendingEvolution[] = [];
      for (const p of projects.slice(0, 10)) {
        const [tasksEnv, evoEnv] = await Promise.all([
          pullState<TaskGraph>(config, p.id, "tasks").catch(() => null),
          pullState<EvolutionBundle>(config, p.id, "evolution").catch(() => null),
        ]);
        if (tasksEnv) {
          for (const t of tasksEnv.data.tasks.filter((t) => t.status === "awaiting-approval")) {
            merges.push({
              projectId: p.id,
              graph: tasksEnv.data,
              taskId: t.id,
              role: t.role,
              objective: t.objective,
              reason: t.approvalReason ?? "merge requires explicit approval",
              files: t.allowedFiles,
            });
          }
        }
        if (evoEnv?.data.candidate && evoEnv.data.candidate.status === "awaiting-approval") {
          evolutions.push({ projectId: p.id, bundle: evoEnv.data, updatedAt: evoEnv.updatedAt });
        }
      }
      return { merges, evolutions };
    },
  });

  const decideMerge = useMutation<string, Error, { m: PendingMerge; action: "approve" | "reject" }>({
    mutationFn: async ({ m, action }) => {
      // Re-pull fresh state right before deciding — the browser may have moved on.
      const fresh = await pullState<TaskGraph>(config, m.projectId, "tasks");
      if (!fresh) throw new Error("task state disappeared from the server");
      const task = fresh.data.tasks.find((t) => t.id === m.taskId);
      if (!task || task.status !== "awaiting-approval") throw new Error("already decided in the studio — nothing to do");
      const next = action === "approve" ? approveTaskInGraph(fresh.data, m.taskId) : rejectTaskInGraph(fresh.data, m.taskId);
      const res = await pushState(config, m.projectId, "tasks", next);
      if (res === "server-newer") throw new Error("the studio pushed newer state — pull refreshed, please decide again");
      return action === "approve" ? "Merge approved — the studio will merge on next sync" : "Merge rejected — change set discarded on next sync";
    },
    onSuccess: (msg) => {
      Alert.alert("Done", msg);
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
    },
    onError: (err) => {
      Alert.alert("Not applied", err.message);
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
    },
  });

  const decideEvolution = useMutation<string, Error, { e: PendingEvolution; action: "approve" | "reject" }>({
    mutationFn: async ({ e, action }) => {
      const fresh = await pullState<EvolutionBundle>(config, e.projectId, "evolution");
      if (!fresh?.data.candidate || fresh.data.candidate.status !== "awaiting-approval") {
        throw new Error("already decided in the studio — nothing to do");
      }
      const next = decideEvolutionInBundle(fresh.data, action, action === "reject" ? "rejected from mobile" : "");
      const res = await pushState(config, e.projectId, "evolution", next);
      if (res === "server-newer") throw new Error("the studio pushed newer state — please decide again");
      const track = fresh.data.candidate.proposal.track;
      return action === "reject"
        ? "Candidate rejected — recorded in the learning history"
        : track === "config"
          ? "Promoted — the studio adopts the new Stable config on next sync (previous config snapshotted)"
          : "Source proposal approved — apply it via Rork; it is NOT live until applied";
    },
    onSuccess: (msg) => {
      Alert.alert("Done", msg);
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
    },
    onError: (err) => {
      Alert.alert("Not applied", err.message);
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
    },
  });

  if (!configured) {
    return (
      <View style={styles.emptyWrap}>
        <CheckCheck color={P.textDim} size={40} />
        <Text style={styles.emptyText}>Connect to your companion server first (Connect tab).</Text>
      </View>
    );
  }

  const merges = pending.data?.merges ?? [];
  const evolutions = pending.data?.evolutions ?? [];
  const busy = decideMerge.isPending || decideEvolution.isPending;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={pending.isFetching} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["approvals"] })} tintColor={P.primary} />}
    >
      {pending.error && <Text style={styles.errText}>{pending.error.message}</Text>}
      {merges.length === 0 && evolutions.length === 0 && !pending.isLoading && (
        <View style={styles.card}>
          <Text style={styles.dimText}>Nothing awaiting approval right now. Agent merges that need you and self-improvement candidates appear here the moment they sync.</Text>
        </View>
      )}

      {merges.length > 0 && <Text style={styles.sectionTitle}>Agent merges</Text>}
      {merges.map((m) => (
        <View key={`${m.projectId}:${m.taskId}`} style={[styles.card, styles.cardWarn]} testID={`merge-${m.taskId}`}>
          <View style={styles.rowCenter}>
            <Text style={styles.roleBadge}>{m.role.toUpperCase()}</Text>
            <Text style={styles.projectTag}>{shortId(m.projectId)}</Text>
          </View>
          <Text style={styles.titleText}>{m.objective}</Text>
          <Text style={styles.dimText}>{m.reason}</Text>
          {m.files.length > 0 && <Text style={styles.monoText}>owns: {m.files.join(", ")}</Text>}
          <View style={styles.btnRow}>
            <Pressable disabled={busy} style={[styles.btn, styles.btnOk]} onPress={() => decideMerge.mutate({ m, action: "approve" })}>
              <Check color={P.success} size={15} />
              <Text style={[styles.btnText, { color: P.success }]}>Approve merge</Text>
            </Pressable>
            <Pressable disabled={busy} style={[styles.btn, styles.btnBad]} onPress={() => decideMerge.mutate({ m, action: "reject" })}>
              <X color={P.danger} size={15} />
              <Text style={[styles.btnText, { color: P.danger }]}>Reject</Text>
            </Pressable>
          </View>
        </View>
      ))}

      {evolutions.length > 0 && <Text style={styles.sectionTitle}>Self-improvement candidates</Text>}
      {evolutions.map((e) => {
        const c = e.bundle.candidate;
        if (!c) return null;
        return (
          <View key={`${e.projectId}:${c.id}`} style={[styles.card, styles.cardEvo]} testID={`evolution-${c.id}`}>
            <View style={styles.rowCenter}>
              <FlaskConical color={P.fuchsia} size={15} />
              <Text style={styles.titleText}>{c.proposal.title}</Text>
            </View>
            <Text style={styles.dimText}>
              {c.proposal.track === "config" ? "Brain Config — really promotable (live)" : "Source proposal — applied via Rork, NOT live until applied"} · risk {c.proposal.risk} · from Stable v{c.baseStableVersion}
            </Text>
            <Text style={styles.dimText}>{c.proposal.objective}</Text>
            <Text style={styles.dimText}>why: {c.proposal.reason}</Text>
            {c.benchmarks.map((b, i) => (
              <Text key={i} style={styles.monoText}>
                {b.metric}: {b.stable}{b.unit} → {b.candidate}{b.unit} ({b.better === "equal" ? "equal" : `${b.better} better`})
              </Text>
            ))}
            <Text style={styles.ageText}>synced {ageOf(e.updatedAt)}</Text>
            <View style={styles.btnRow}>
              <Pressable disabled={busy} style={[styles.btn, styles.btnOk]} onPress={() => decideEvolution.mutate({ e, action: "approve" })}>
                <Check color={P.success} size={15} />
                <Text style={[styles.btnText, { color: P.success }]}>Approve</Text>
              </Pressable>
              <Pressable disabled={busy} style={[styles.btn, styles.btnBad]} onPress={() => decideEvolution.mutate({ e, action: "reject" })}>
                <X color={P.danger} size={15} />
                <Text style={[styles.btnText, { color: P.danger }]}>Reject</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      <Text style={styles.footnote}>
        Decisions re-pull fresh state first and push with newer-wins — if the studio decided meanwhile, your tap is refused honestly instead of overwriting it.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, gap: 10 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: P.background, padding: 28, gap: 10 },
  emptyText: { color: P.textDim, fontSize: 13, textAlign: "center" as const },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  cardWarn: { borderColor: "rgba(251,191,36,0.35)" },
  cardEvo: { borderColor: "rgba(232,121,249,0.35)" },
  rowCenter: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  sectionTitle: { color: P.textDim, fontSize: 11, fontWeight: "700" as const, textTransform: "uppercase" as const, letterSpacing: 1, marginTop: 4 },
  titleText: { color: P.text, fontSize: 13.5, fontWeight: "700" as const, flex: 1 },
  dimText: { color: P.textDim, fontSize: 12, lineHeight: 17 },
  monoText: { color: P.textDim, fontSize: 10.5, fontFamily: "monospace" as const },
  errText: { color: P.danger, fontSize: 12 },
  ageText: { color: "#5A6C8C", fontSize: 10.5 },
  roleBadge: { color: P.accent, backgroundColor: "rgba(167,139,250,0.12)", fontSize: 9.5, fontWeight: "800" as const, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 7, overflow: "hidden" as const },
  projectTag: { color: "#5A6C8C", fontSize: 10.5, fontFamily: "monospace" as const },
  btnRow: { flexDirection: "row" as const, gap: 8, marginTop: 2 },
  btn: { flexDirection: "row" as const, alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 8, minHeight: 40 },
  btnOk: { borderColor: "rgba(52,211,153,0.45)", backgroundColor: "rgba(52,211,153,0.10)" },
  btnBad: { borderColor: "rgba(251,113,133,0.45)", backgroundColor: "rgba(251,113,133,0.10)" },
  btnText: { fontSize: 12.5, fontWeight: "700" as const },
  footnote: { color: "#4A5A78", fontSize: 11, lineHeight: 16, marginTop: 8 },
});
