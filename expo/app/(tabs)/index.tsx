import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Activity, AlertTriangle, RefreshCw, Server, WifiOff } from "lucide-react-native";
import React from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import Colors from "@/constants/colors";
import type { PromptQueue, TaskGraph } from "@/lib/companion";
import { ageOf, pullState, shortId } from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";

const P = Colors.palette;

interface ProjectSummary {
  id: string;
  updatedAt: number;
  queueWaiting: number;
  queueRunning: number;
  queueDone: number;
  queueFailed: number;
  tasksAwaiting: number;
  tasksMerged: number;
  tasksTotal: number;
  lastPrompt: string | null;
}

/** Live dashboard — health, synced projects, queue + agent activity, honest data age. */
export default function DashboardScreen() {
  const { configured, health, healthError, healthUpdatedAt, projects, projectsError, config, refetchAll } = useCompanion();

  const summaries = useQuery<ProjectSummary[], Error>({
    queryKey: ["project-summaries", config.url, projects.map((p) => `${p.id}:${p.updatedAt}`).join(",")],
    enabled: configured && projects.length > 0,
    queryFn: async () => {
      const out: ProjectSummary[] = [];
      for (const p of projects.slice(0, 10)) {
        const [queueEnv, tasksEnv] = await Promise.all([
          pullState<PromptQueue>(config, p.id, "queue").catch(() => null),
          pullState<TaskGraph>(config, p.id, "tasks").catch(() => null),
        ]);
        const items = queueEnv?.data.items ?? [];
        const tasks = tasksEnv?.data.tasks ?? [];
        out.push({
          id: p.id,
          updatedAt: p.updatedAt,
          queueWaiting: items.filter((i) => i.status === "waiting").length,
          queueRunning: items.filter((i) => i.status === "running").length,
          queueDone: items.filter((i) => i.status === "completed").length,
          queueFailed: items.filter((i) => i.status === "failed").length,
          tasksAwaiting: tasks.filter((t) => t.status === "awaiting-approval").length,
          tasksMerged: tasks.filter((t) => t.status === "merged").length,
          tasksTotal: tasks.length,
          lastPrompt: items.length > 0 ? items[items.length - 1].prompt : null,
        });
      }
      return out;
    },
  });

  if (!configured) {
    return (
      <View style={styles.emptyWrap} testID="dashboard-not-configured">
        <Server color={P.textDim} size={40} />
        <Text style={styles.emptyTitle}>Not connected</Text>
        <Text style={styles.emptyText}>Connect to the same companion server your AUN studio uses — everything here reads live from it.</Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push("/settings")}>
          <Text style={styles.primaryBtnText}>Set up connection</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={summaries.isFetching} onRefresh={() => void refetchAll()} tintColor={P.primary} />}
    >
      {/* Health card */}
      <View style={styles.card} testID="health-card">
        <View style={styles.rowCenter}>
          {healthError ? <WifiOff color={P.danger} size={18} /> : <Activity color={P.success} size={18} />}
          <Text style={styles.cardTitle}>Companion server</Text>
          <Text style={[styles.badge, healthError ? styles.badgeDanger : styles.badgeOk]}>{healthError ? "UNREACHABLE" : health ? `v${health.version ?? "?"} ONLINE` : "checking…"}</Text>
        </View>
        {healthError ? (
          <Text style={styles.errText}>{healthError}</Text>
        ) : health ? (
          <Text style={styles.dimText}>
            {health.stateProjects ?? 0} synced project(s) · {health.jobs ?? 0} stored job(s)
            {typeof health.startedAt === "number" ? ` · process up since ${new Date(health.startedAt).toLocaleTimeString()}` : " · v4 needed for restart proof"}
          </Text>
        ) : null}
        <Text style={styles.ageText}>checked {ageOf(healthUpdatedAt)}</Text>
      </View>

      {/* Projects */}
      <Text style={styles.sectionTitle}>Synced projects</Text>
      {projectsError && (
        <View style={styles.card}>
          <View style={styles.rowCenter}>
            <AlertTriangle color={P.warning} size={16} />
            <Text style={styles.errText}>{projectsError}</Text>
          </View>
        </View>
      )}
      {!projectsError && projects.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.dimText}>No synced projects yet — open a project in the AUN studio with the companion configured; it syncs queue, memory, checkpoints, tasks and evolution state here.</Text>
        </View>
      )}
      {(summaries.data ?? []).map((s) => (
        <Pressable key={s.id} style={styles.card} testID={`project-${s.id}`} onPress={() => router.push(`/project/${s.id}`)}>
          <View style={styles.rowCenter}>
            <Text style={styles.projectId}>{shortId(s.id)}</Text>
            {s.queueRunning > 0 && <Text style={[styles.badge, styles.badgeRun]}>BUILDING</Text>}
            {s.tasksAwaiting > 0 && <Text style={[styles.badge, styles.badgeWarn]}>{s.tasksAwaiting} approval(s)</Text>}
            <Text style={styles.ageText}>{ageOf(s.updatedAt)}</Text>
          </View>
          {s.lastPrompt && (
            <Text style={styles.dimText} numberOfLines={1}>
              last: “{s.lastPrompt}”
            </Text>
          )}
          <Text style={styles.statLine}>
            queue {s.queueWaiting} waiting · {s.queueRunning} running · {s.queueDone} done{s.queueFailed > 0 ? ` · ${s.queueFailed} failed` : ""}
            {s.tasksTotal > 0 ? `   agents ${s.tasksMerged}/${s.tasksTotal} merged` : ""}
          </Text>
          <Text style={styles.tapHint}>tap for memory & checkpoints ›</Text>
        </Pressable>
      ))}
      {summaries.isLoading && projects.length > 0 && (
        <View style={styles.rowCenter}>
          <RefreshCw color={P.textDim} size={14} />
          <Text style={styles.dimText}> loading project details…</Text>
        </View>
      )}
      <Text style={styles.footnote}>
        Everything reads live from your server — data age is always shown, unreachable is shown as unreachable, never hidden.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, gap: 10 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: P.background, padding: 28, gap: 10 },
  emptyTitle: { color: P.text, fontSize: 17, fontWeight: "700" as const },
  emptyText: { color: P.textDim, fontSize: 13, textAlign: "center" as const, lineHeight: 19 },
  primaryBtn: { marginTop: 6, backgroundColor: "rgba(34,211,238,0.12)", borderColor: "rgba(34,211,238,0.45)", borderWidth: 1, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  primaryBtnText: { color: P.primary, fontWeight: "700" as const, fontSize: 14 },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 5 },
  rowCenter: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  cardTitle: { color: P.text, fontSize: 13.5, fontWeight: "700" as const, flex: 1 },
  sectionTitle: { color: P.textDim, fontSize: 11, fontWeight: "700" as const, textTransform: "uppercase" as const, letterSpacing: 1, marginTop: 6 },
  badge: { fontSize: 9.5, fontWeight: "800" as const, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 7, overflow: "hidden" as const },
  badgeOk: { color: P.success, backgroundColor: "rgba(52,211,153,0.12)" },
  badgeDanger: { color: P.danger, backgroundColor: "rgba(251,113,133,0.12)" },
  badgeRun: { color: P.primary, backgroundColor: "rgba(34,211,238,0.12)" },
  badgeWarn: { color: P.warning, backgroundColor: "rgba(251,191,36,0.12)" },
  dimText: { color: P.textDim, fontSize: 12, lineHeight: 17 },
  errText: { color: P.danger, fontSize: 12, flex: 1 },
  ageText: { color: "#5A6C8C", fontSize: 10.5, marginLeft: "auto" as const },
  projectId: { color: P.text, fontSize: 13, fontWeight: "700" as const, fontFamily: "monospace" as const },
  statLine: { color: P.textDim, fontSize: 11.5, fontFamily: "monospace" as const },
  footnote: { color: "#4A5A78", fontSize: 11, lineHeight: 16, marginTop: 8 },
  tapHint: { color: "#4A5A78", fontSize: 10.5, marginTop: 2 },
});
