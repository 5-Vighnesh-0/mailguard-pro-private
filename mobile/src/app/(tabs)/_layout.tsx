import { Tabs } from "expo-router/js-tabs";
import { Platform } from "react-native";
import { Icon } from "../../components/Icon";
import { useReduceMotion } from "../../lib/motion";
import { color, font } from "../../lib/theme";

export default function TabLayout() {
  const reduce = useReduceMotion();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // A short directional slide shows which way you moved between tabs; Reduce Motion crossfades instead
        animation: reduce ? "fade" : "shift",
        tabBarActiveTintColor: color.accentSoft,
        tabBarInactiveTintColor: color.inkDim,
        // Native bars size themselves around the safe area; the web one is too short for the labels
        tabBarStyle: { backgroundColor: "rgba(10,11,14,0.94)", borderTopColor: color.line, ...(Platform.OS === "web" ? { height: 58, paddingBottom: 6 } : null) },
        tabBarLabelStyle: { fontSize: 11, ...font.bodySemi, lineHeight: 14 },
        sceneStyle: { backgroundColor: color.void },
      }}
    >
      <Tabs.Screen name="(analyze)" options={{ title: "Scan", tabBarIcon: ({ color: c }) => <Icon ios="shield.lefthalf.filled" material="shield" color={c} size={22} /> }} />
      <Tabs.Screen name="(history)" options={{ title: "History", tabBarIcon: ({ color: c }) => <Icon ios="clock.arrow.circlepath" material="history" color={c} size={22} /> }} />
      <Tabs.Screen name="(compare)" options={{ title: "Compare", tabBarIcon: ({ color: c }) => <Icon ios="square.split.2x1" material="compare" color={c} size={22} /> }} />
      <Tabs.Screen name="(message)" options={{ title: "Message", tabBarIcon: ({ color: c }) => <Icon ios="envelope.badge.shield.half.filled" material="mark_email_unread" color={c} size={22} /> }} />
      <Tabs.Screen name="(learn)" options={{ title: "Learn", tabBarIcon: ({ color: c }) => <Icon ios="book" material="menu_book" color={c} size={22} /> }} />
    </Tabs>
  );
}
