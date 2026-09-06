import { Tabs } from "expo-router";
import { Activity, Brain, CheckCheck, Hammer, ListPlus, Settings } from "lucide-react-native";
import React from "react";

import Colors from "@/constants/colors";

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors.palette.primary,
        tabBarInactiveTintColor: Colors.light.tabIconDefault,
        tabBarStyle: { backgroundColor: Colors.palette.card, borderTopColor: Colors.palette.border },
        headerStyle: { backgroundColor: Colors.palette.card },
        headerTintColor: Colors.palette.text,
        headerTitleStyle: { fontWeight: "700" as const, fontSize: 15 },
        sceneStyle: { backgroundColor: Colors.palette.background },
        headerShown: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Dashboard",
          headerTitle: "AUN Deep Mind — Companion",
          tabBarIcon: ({ color }) => <Activity color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="build"
        options={{
          title: "Build",
          headerTitle: "Build — on this phone",
          tabBarIcon: ({ color }) => <Hammer color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="approvals"
        options={{
          title: "Approvals",
          headerTitle: "Approvals",
          tabBarIcon: ({ color }) => <CheckCheck color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="queue"
        options={{
          title: "Queue",
          headerTitle: "Prompt Queue",
          tabBarIcon: ({ color }) => <ListPlus color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="memory"
        options={{
          title: "Memory",
          headerTitle: "Your Memory",
          tabBarIcon: ({ color }) => <Brain color={color} size={22} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Connect",
          headerTitle: "Server Connection",
          tabBarIcon: ({ color }) => <Settings color={color} size={22} />,
        }}
      />
    </Tabs>
  );
}
