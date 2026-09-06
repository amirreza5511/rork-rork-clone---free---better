import { Github, Loader2, RefreshCw, Server, ShieldCheck, Wifi } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import Colors from "@/constants/colors";
import { fetchHealth, selfUpdateFromPhone } from "@/lib/companion";
import { useCompanion } from "@/lib/CompanionContext";
import { loadConnections, saveConnections } from "@/lib/connections";
import { validateToken } from "@/lib/githubPublish";

const P = Colors.palette;

/** Server connection — same URL + AUN_TOKEN as the web studio's "My Server". */
export default function SettingsScreen() {
  const { config, saveConfig, health, configured } = useCompanion();
  const [url, setUrl] = useState<string>(config.url);
  const [token, setToken] = useState<string>(config.token);
  const [testing, setTesting] = useState<boolean>(false);
  const [updateSource, setUpdateSource] = useState<string>("");
  const [updating, setUpdating] = useState<boolean>(false);
  const [ghToken, setGhToken] = useState<string>("");
  const [ghUser, setGhUser] = useState<string>("");
  const [ghConnecting, setGhConnecting] = useState<boolean>(false);

  React.useEffect(() => {
    setUrl(config.url);
    setToken(config.token);
  }, [config]);

  useEffect(() => {
    void loadConnections().then((c) => {
      setGhToken(c.githubToken);
      setGhUser(c.githubUser);
    });
  }, []);

  /** Multi-destination Deployment (Phase 5 of the 5-piece plan): a SECOND real
   * hosting destination alongside the companion server — GitHub Pages. */
  const connectGithub = async () => {
    const trimmed = ghToken.trim();
    if (!trimmed) {
      Alert.alert("Missing", "Paste a GitHub personal access token first (needs the 'repo' scope).");
      return;
    }
    setGhConnecting(true);
    try {
      const { login } = await validateToken(trimmed);
      await saveConnections({ githubToken: trimmed, githubUser: login });
      setGhUser(login);
      Alert.alert("Connected", `GitHub Pages is now a publish destination for @${login}.`);
    } catch (err) {
      Alert.alert("Connection failed", `${err instanceof Error ? err.message : String(err)}\n\nNothing was saved — check the token and try again.`);
    } finally {
      setGhConnecting(false);
    }
  };

  const testAndSave = async () => {
    const next = { url: url.trim(), token: token.trim() };
    if (!next.url || !next.token) {
      Alert.alert("Missing", "Both the server URL and the token are required.");
      return;
    }
    setTesting(true);
    try {
      const h = await fetchHealth(next);
      await saveConfig(next);
      Alert.alert(
        "Connected",
        `Companion v${h.version ?? "?"} answered.\n${h.stateProjects ?? 0} synced project(s).${(h.version ?? 0) < 4 ? "\n\nNote: v4 is required for the project index, agent-task approvals and evolution sync — reinstall with the one-line command from the studio's Settings page." : ""}`,
      );
    } catch (err) {
      Alert.alert("Connection failed", `${String(err).slice(0, 160)}\n\nNothing was saved — fix the URL/token and try again.`);
    } finally {
      setTesting(false);
    }
  };

  const runSelfUpdate = () => {
    if (!configured) {
      Alert.alert("Not connected", "Connect to your companion server first.");
      return;
    }
    if (!updateSource.trim()) {
      Alert.alert("No source pasted", "Paste the companion's own .mjs source text below first — nothing is pushed without it.");
      return;
    }
    Alert.alert(
      "Self-update the companion?",
      "This overwrites the running server process with the pasted source and restarts it. The server keeps a .bak backup of the current version and refuses the update if the new source fails a syntax check — but this still touches a live server. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Update",
          style: "destructive",
          onPress: async () => {
            setUpdating(true);
            try {
              const res = await selfUpdateFromPhone(config, updateSource);
              if (res.ok) {
                Alert.alert("Updated", res.message);
                setUpdateSource("");
              } else {
                Alert.alert("Not applied", res.message);
              }
            } catch (err) {
              Alert.alert("Failed", err instanceof Error ? err.message : String(err));
            } finally {
              setUpdating(false);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.rowCenter}>
          <Server color={P.primary} size={17} />
          <Text style={styles.cardTitle}>Companion server</Text>
          {configured && health && <Text style={styles.badgeOk}>CONNECTED</Text>}
        </View>
        <Text style={styles.dimText}>
          The same single-file server your AUN studio uses (Settings → My Server). The phone reads and writes the SAME synced state — no separate account, no cloud.
        </Text>
        <Text style={styles.label}>Server URL</Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://your-server.example.com:8787"
          placeholderTextColor="#4A5A78"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={styles.input}
          testID="server-url"
        />
        <Text style={styles.label}>AUN token</Text>
        <TextInput
          value={token}
          onChangeText={setToken}
          placeholder="the AUN_TOKEN you started the companion with"
          placeholderTextColor="#4A5A78"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={styles.input}
          testID="server-token"
        />
        <Pressable onPress={() => void testAndSave()} disabled={testing} style={[styles.btn, testing && { opacity: 0.5 }]} testID="connect-btn">
          {testing ? <Loader2 color={P.primary} size={16} /> : <Wifi color={P.primary} size={16} />}
          <Text style={styles.btnText}>{testing ? "Testing…" : "Test & save"}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.rowCenter}>
          <Github color={P.text} size={16} />
          <Text style={styles.cardTitle}>GitHub Pages (free)</Text>
          {ghUser ? <Text style={styles.badgeOk}>@{ghUser}</Text> : null}
        </View>
        <Text style={styles.dimText}>
          A second publish destination alongside your companion server — pick either one when you publish, and a failed deploy auto-rolls back to the last working version on that SAME destination.
        </Text>
        <Text style={styles.label}>Personal access token</Text>
        <TextInput
          value={ghToken}
          onChangeText={setGhToken}
          placeholder="ghp_… (needs the 'repo' scope)"
          placeholderTextColor="#4A5A78"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={styles.input}
          testID="github-token"
        />
        <Pressable onPress={() => void connectGithub()} disabled={ghConnecting} style={[styles.btn, ghConnecting && { opacity: 0.5 }]} testID="github-connect-btn">
          {ghConnecting ? <Loader2 color={P.primary} size={16} /> : <Github color={P.primary} size={16} />}
          <Text style={styles.btnText}>{ghConnecting ? "Connecting…" : "Connect GitHub"}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.rowCenter}>
          <RefreshCw color={P.accent} size={16} />
          <Text style={styles.cardTitle}>Self-update companion (Gap B)</Text>
          {health?.selfUpdate === false && <Text style={styles.badgeWarn}>v{health?.version ?? "?"} — no /update</Text>}
        </View>
        <Text style={styles.dimText}>
          Same remote-update flow as the web studio: paste the companion's own source, it's syntax-checked and backed up to .bak server-side before overwrite, and the process restarts — success is only claimed once a real restart is proven (a later startedAt), never assumed.
        </Text>
        <TextInput
          value={updateSource}
          onChangeText={setUpdateSource}
          placeholder="Paste the companion .mjs source here…"
          placeholderTextColor="#4A5A78"
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          style={[styles.input, { minHeight: 90 }]}
          testID="self-update-source"
        />
        <Pressable onPress={runSelfUpdate} disabled={updating} style={[styles.btn, { borderColor: "rgba(167,139,250,0.45)", backgroundColor: "rgba(167,139,250,0.10)" }, updating && { opacity: 0.5 }]} testID="self-update-btn">
          {updating ? <Loader2 color={P.accent} size={16} /> : <RefreshCw color={P.accent} size={16} />}
          <Text style={[styles.btnText, { color: P.accent }]}>{updating ? "Updating…" : "Push self-update"}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.rowCenter}>
          <ShieldCheck color={P.success} size={16} />
          <Text style={styles.cardTitle}>Honesty rules</Text>
        </View>
        <Text style={styles.dimText}>
          • Every screen shows data AGE — you always know how fresh it is.{"\n"}
          • Approvals re-pull fresh state and push newer-wins — a decision made in the studio is never overwritten.{"\n"}
          • The phone never runs builds; queued prompts wait for the studio honestly.{"\n"}
          • The token is stored only on this device.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: P.background },
  content: { padding: 14, gap: 12 },
  card: { backgroundColor: P.card, borderColor: P.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  rowCenter: { flexDirection: "row" as const, alignItems: "center", gap: 8 },
  cardTitle: { color: P.text, fontSize: 14, fontWeight: "700" as const, flex: 1 },
  dimText: { color: P.textDim, fontSize: 12, lineHeight: 18 },
  label: { color: P.textDim, fontSize: 10.5, fontWeight: "700" as const, textTransform: "uppercase" as const, letterSpacing: 0.8, marginTop: 4 },
  input: { color: P.text, fontSize: 13.5, borderColor: P.border, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: P.cardSoft, minHeight: 44 },
  btn: { flexDirection: "row" as const, alignItems: "center", justifyContent: "center", gap: 7, borderColor: "rgba(34,211,238,0.45)", borderWidth: 1, backgroundColor: "rgba(34,211,238,0.10)", borderRadius: 11, paddingVertical: 11, marginTop: 6, minHeight: 44 },
  btnText: { color: P.primary, fontSize: 13.5, fontWeight: "700" as const },
  badgeOk: { color: P.success, backgroundColor: "rgba(52,211,153,0.12)", fontSize: 9.5, fontWeight: "800" as const, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 7, overflow: "hidden" as const },
  badgeWarn: { color: "#FBBF24", backgroundColor: "rgba(251,191,36,0.12)", fontSize: 9.5, fontWeight: "800" as const, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 7, overflow: "hidden" as const },
});
