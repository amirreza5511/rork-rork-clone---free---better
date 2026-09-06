import { Archive, ArchiveRestore, Bot, Brain, Check, Pencil, Plus, Trash2, User, X } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import Colors from "@/constants/colors";
import type { UserMemoryCategory, UserMemoryItem } from "@/lib/userMemory";
import {
  addUserMemory,
  confirmUserMemory,
  deleteUserMemory,
  isUserMemoryStale,
  loadUserMemories,
  setUserMemoryArchived,
  updateUserMemory,
} from "@/lib/userMemory";

const P = Colors.palette;

const CATEGORIES: UserMemoryCategory[] = ["style", "preference", "lesson", "fact"];
const CATEGORY_COLOR: Record<UserMemoryCategory, string> = {
  style: P.primary,
  preference: P.accent,
  lesson: P.warning,
  fact: P.success,
};
const CATEGORY_LABEL: Record<UserMemoryCategory, string> = {
  style: "Style",
  preference: "Preference",
  lesson: "Lesson learned",
  fact: "Fact",
};

type FilterTab = "all" | UserMemoryCategory | "archived";

/**
 * Phase 11 (phone gap fix) — user-level memory management screen. Mirrors
 * web's Memory.tsx: view every user-level memory, filter by category, edit,
 * delete, and handle staleness (confirm / edit / archive) without ever
 * silently deleting anything. Project memory (buildMemory.ts) is a
 * completely separate layer and is intentionally NOT shown here.
 */
export default function MemoryScreen() {
  const [items, setItems] = useState<UserMemoryItem[]>([]);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [adding, setAdding] = useState<boolean>(false);
  const [draftText, setDraftText] = useState<string>("");
  const [draftCategory, setDraftCategory] = useState<UserMemoryCategory>("preference");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState<string>("");

  const refresh = useCallback(async () => {
    const loaded = await loadUserMemories();
    setItems(loaded);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const now = Date.now();
  const visible = useMemo(() => {
    if (filter === "all") return items.filter((m) => !m.archived);
    if (filter === "archived") return items.filter((m) => m.archived);
    return items.filter((m) => !m.archived && m.category === filter);
  }, [items, filter]);

  const staleCount = useMemo(() => items.filter((m) => !m.archived && isUserMemoryStale(m, undefined, now)).length, [items, now]);

  const handleAdd = useCallback(async () => {
    if (!draftText.trim()) return;
    await addUserMemory(draftCategory, draftText, false);
    setDraftText("");
    setAdding(false);
    await refresh();
  }, [draftText, draftCategory, refresh]);

  const handleDelete = useCallback(
    (id: string) => {
      Alert.alert("Forget this memory?", "This permanently deletes it (archiving keeps it instead, if you're unsure).", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void deleteUserMemory(id).then(refresh);
          },
        },
      ]);
    },
    [refresh],
  );

  const handleSaveEdit = useCallback(async () => {
    if (editingId && editText.trim()) {
      await updateUserMemory(editingId, editText);
      await refresh();
    }
    setEditingId(null);
  }, [editingId, editText, refresh]);

  const handleConfirm = useCallback(
    (id: string) => {
      void confirmUserMemory(id).then(refresh);
    },
    [refresh],
  );

  const handleArchive = useCallback(
    (id: string, archived: boolean) => {
      void setUserMemoryArchived(id, archived).then(refresh);
    },
    [refresh],
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Brain color={P.primary} size={20} />
        <Text style={styles.title}>Your memory</Text>
      </View>
      <Text style={styles.subtitle}>
        Preferences, facts, and lessons Deep Mind knows about you — applied across every project on this phone. View, edit, or
        delete anything. Nothing is ever changed or removed without you.
      </Text>

      {staleCount > 0 && (
        <View style={styles.staleBanner} testID="stale-banner">
          <Text style={styles.staleBannerText}>
            {staleCount} memor{staleCount === 1 ? "y hasn't" : "ies haven't"} been reconfirmed in a while. They're still used, but
            marked unconfirmed until you check them.
          </Text>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        {(["all", ...CATEGORIES, "archived"] as FilterTab[]).map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={[styles.filterChip, filter === f && styles.filterChipActive]} testID={`filter-${f}`}>
            <Text style={[styles.filterChipText, filter === f && styles.filterChipTextActive]}>
              {f === "all" ? "All" : f === "archived" ? "Archived" : CATEGORY_LABEL[f]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {!adding ? (
        <Pressable style={styles.addBtn} onPress={() => setAdding(true)} testID="add-memory-btn">
          <Plus color={P.primary} size={16} />
          <Text style={styles.addBtnText}>Teach it something</Text>
        </Pressable>
      ) : (
        <View style={styles.addCard}>
          <View style={styles.categoryRow}>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c}
                onPress={() => setDraftCategory(c)}
                style={[styles.catChip, { borderColor: CATEGORY_COLOR[c] }, draftCategory === c && { backgroundColor: `${CATEGORY_COLOR[c]}22` }]}
              >
                <Text style={[styles.catChipText, { color: CATEGORY_COLOR[c] }]}>{CATEGORY_LABEL[c]}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setAdding(false)} style={styles.iconBtn}>
              <X color={P.textDim} size={16} />
            </Pressable>
          </View>
          <TextInput
            value={draftText}
            onChangeText={setDraftText}
            placeholder='e.g. "I prefer dark themes" or "Always ask before deleting files"'
            placeholderTextColor={P.textDim}
            multiline
            style={styles.input}
            testID="memory-draft-input"
          />
          <Pressable
            style={[styles.saveBtn, !draftText.trim() && styles.saveBtnDisabled]}
            disabled={!draftText.trim()}
            onPress={() => void handleAdd()}
            testID="memory-save-btn"
          >
            <Text style={styles.saveBtnText}>Remember this</Text>
          </Pressable>
        </View>
      )}

      {loaded && visible.length === 0 && (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            {filter === "archived" ? "No archived memories." : "Nothing here yet — build a few apps or add one above."}
          </Text>
        </View>
      )}

      {visible.map((m) => {
        const stale = isUserMemoryStale(m, undefined, now);
        return (
          <View key={m.id} style={styles.memCard} testID={`memory-${m.id}`}>
            {editingId === m.id ? (
              <View>
                <TextInput value={editText} onChangeText={setEditText} multiline style={styles.input} testID="memory-edit-input" />
                <View style={styles.rowGap}>
                  <Pressable style={styles.smallBtn} onPress={() => void handleSaveEdit()} testID="memory-edit-save">
                    <Text style={styles.smallBtnText}>Save</Text>
                  </Pressable>
                  <Pressable style={styles.smallBtnGhost} onPress={() => setEditingId(null)}>
                    <Text style={styles.smallBtnGhostText}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View>
                <View style={styles.memTopRow}>
                  <Text style={[styles.catBadge, { color: CATEGORY_COLOR[m.category], borderColor: CATEGORY_COLOR[m.category] }]}>
                    {CATEGORY_LABEL[m.category]}
                  </Text>
                  {m.auto ? <Bot color={P.textDim} size={13} /> : <User color={P.textDim} size={13} />}
                  {stale && !m.archived && (
                    <Text style={styles.staleBadge} testID="stale-badge">
                      UNCONFIRMED
                    </Text>
                  )}
                  {m.archived && <Text style={styles.archivedBadge}>ARCHIVED</Text>}
                </View>
                <Text style={styles.memText}>{m.text}</Text>
                <View style={styles.actionsRow}>
                  {stale && !m.archived && (
                    <Pressable style={styles.actionBtn} onPress={() => handleConfirm(m.id)} testID={`confirm-${m.id}`}>
                      <Check color={P.success} size={14} />
                      <Text style={[styles.actionText, { color: P.success }]}>Still true</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => {
                      setEditingId(m.id);
                      setEditText(m.text);
                    }}
                    testID={`edit-${m.id}`}
                  >
                    <Pencil color={P.textDim} size={14} />
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => handleArchive(m.id, !m.archived)} testID={`archive-${m.id}`}>
                    {m.archived ? <ArchiveRestore color={P.textDim} size={14} /> : <Archive color={P.textDim} size={14} />}
                    <Text style={styles.actionText}>{m.archived ? "Restore" : "Archive"}</Text>
                  </Pressable>
                  <Pressable style={styles.actionBtn} onPress={() => handleDelete(m.id)} testID={`delete-${m.id}`}>
                    <Trash2 color={P.danger} size={14} />
                    <Text style={[styles.actionText, { color: P.danger }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        );
      })}

      <Text style={styles.footnote}>
        This is your personal memory only — it never mixes with any single project's own facts, which stay isolated per project.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, paddingBottom: 40, gap: 10 },
  headerRow: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  title: { color: P.text, fontSize: 18, fontWeight: "800" as const },
  subtitle: { color: P.textDim, fontSize: 12.5, lineHeight: 18 },
  staleBanner: { backgroundColor: "rgba(251,191,36,0.1)", borderColor: "rgba(251,191,36,0.35)", borderWidth: 1, borderRadius: 12, padding: 10 },
  staleBannerText: { color: P.warning, fontSize: 12, lineHeight: 17 },
  filterRow: { flexGrow: 0, marginVertical: 2 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: P.border, marginRight: 8 },
  filterChipActive: { backgroundColor: "rgba(34,211,238,0.12)", borderColor: P.primary },
  filterChipText: { color: P.textDim, fontSize: 12, fontWeight: "600" as const },
  filterChipTextActive: { color: P.primary },
  addBtn: { flexDirection: "row" as const, alignItems: "center", gap: 6, alignSelf: "flex-start" as const, borderWidth: 1, borderColor: "rgba(34,211,238,0.4)", backgroundColor: "rgba(34,211,238,0.08)", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  addBtnText: { color: P.primary, fontWeight: "700" as const, fontSize: 13 },
  addCard: { backgroundColor: P.card, borderColor: "rgba(34,211,238,0.3)", borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  categoryRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center", gap: 6 },
  catChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  catChipText: { fontSize: 11, fontWeight: "700" as const },
  iconBtn: { marginLeft: "auto" as const, padding: 4 },
  input: { color: P.text, fontSize: 13, backgroundColor: P.cardSoft, borderColor: P.border, borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 44, textAlignVertical: "top" as const },
  saveBtn: { alignSelf: "flex-start" as const, backgroundColor: P.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  saveBtnDisabled: { opacity: 0.4 },
  saveBtnText: { color: "#031218", fontWeight: "800" as const, fontSize: 13 },
  emptyCard: { borderWidth: 1, borderStyle: "dashed" as const, borderColor: P.border, borderRadius: 14, padding: 20, alignItems: "center" },
  emptyText: { color: P.textDim, fontSize: 12.5, textAlign: "center" as const },
  memCard: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  memTopRow: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  catBadge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, fontSize: 9.5, fontWeight: "800" as const, textTransform: "uppercase" as const },
  staleBadge: { color: P.warning, fontSize: 9.5, fontWeight: "800" as const, marginLeft: "auto" as const },
  archivedBadge: { color: P.textDim, fontSize: 9.5, fontWeight: "800" as const, marginLeft: "auto" as const },
  memText: { color: P.text, fontSize: 13.5, lineHeight: 19 },
  actionsRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 14, marginTop: 2 },
  actionBtn: { flexDirection: "row" as const, alignItems: "center", gap: 4 },
  actionText: { color: P.textDim, fontSize: 11.5, fontWeight: "600" as const },
  rowGap: { flexDirection: "row" as const, gap: 8 },
  smallBtn: { backgroundColor: P.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  smallBtnText: { color: "#031218", fontWeight: "800" as const, fontSize: 12 },
  smallBtnGhost: { borderWidth: 1, borderColor: P.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  smallBtnGhostText: { color: P.textDim, fontWeight: "700" as const, fontSize: 12 },
  footnote: { color: "#4A5A78", fontSize: 11, lineHeight: 16, marginTop: 6 },
});
