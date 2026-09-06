import { useFocusEffect, router } from "expo-router";
import { Hammer, Plus } from "lucide-react-native";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import Colors from "@/constants/colors";
import type { BuildProject } from "@/lib/buildProjects";
import { createProject, listProjects } from "@/lib/buildProjects";
import { ageOf } from "@/lib/companion";

const P = Colors.palette;

/** Phone-native build projects — a second, self-sufficient way to build (not just watch the PC). */
export default function BuildListScreen() {
  const [projects, setProjects] = useState<BuildProject[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [name, setName] = useState<string>("");

  const refresh = useCallback(() => {
    setLoading(true);
    listProjects()
      .then(setProjects)
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(refresh);

  const onCreate = async () => {
    const project = await createProject(name || "New project");
    setModalOpen(false);
    setName("");
    router.push(`/build/${project.id}`);
  };

  return (
    <View style={styles.screen}>
      {loading ? (
        <ActivityIndicator color={P.primary} style={{ marginTop: 40 }} />
      ) : projects.length === 0 ? (
        <View style={styles.empty}>
          <Hammer color={P.textDim} size={32} />
          <Text style={styles.emptyText}>No phone projects yet. Start one — it builds right here, no PC needed.</Text>
        </View>
      ) : (
        <FlatList
          data={projects}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => router.push(`/build/${item.id}`)} testID={`build-project-${item.id}`}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardMeta}>
                {item.files.length} file(s) · updated {ageOf(item.updatedAt)}
              </Text>
            </Pressable>
          )}
        />
      )}
      <Pressable style={styles.fab} onPress={() => setModalOpen(true)} testID="new-build-project">
        <Plus color="#04121A" size={24} />
      </Pressable>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>New project</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Habit tracker"
              placeholderTextColor={P.textDim}
              value={name}
              onChangeText={setName}
              autoFocus
              testID="new-project-name-input"
            />
            <View style={styles.modalRow}>
              <Pressable style={styles.modalBtnGhost} onPress={() => setModalOpen(false)}>
                <Text style={styles.modalBtnGhostText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.modalBtn} onPress={onCreate} testID="create-project-confirm">
                <Text style={styles.modalBtnText}>Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  list: { padding: 14, gap: 10 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 30 },
  emptyText: { color: P.textDim, fontSize: 13, textAlign: "center" as const },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  cardTitle: { color: P.text, fontSize: 15, fontWeight: "700" as const },
  cardMeta: { color: P.textDim, fontSize: 11.5 },
  fab: {
    position: "absolute" as const,
    right: 20,
    bottom: 24,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: P.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: P.primary,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 24 },
  modalCard: { width: "100%" as const, backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 16, padding: 18, gap: 14 },
  modalTitle: { color: P.text, fontSize: 16, fontWeight: "700" as const },
  input: { backgroundColor: P.cardSoft, borderColor: P.border, borderWidth: 1, borderRadius: 10, padding: 12, color: P.text, fontSize: 14 },
  modalRow: { flexDirection: "row" as const, justifyContent: "flex-end", gap: 10 },
  modalBtn: { backgroundColor: P.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  modalBtnText: { color: "#04121A", fontWeight: "700" as const, fontSize: 13 },
  modalBtnGhost: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  modalBtnGhostText: { color: P.textDim, fontWeight: "700" as const, fontSize: 13 },
});
