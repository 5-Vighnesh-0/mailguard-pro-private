import { Tabs } from "expo-router/js-tabs";
import { Icon } from "../../components/Icon";
import { TabBar } from "../../components/TabBar";
import { useReduceMotion } from "../../lib/motion";
import { color } from "../../lib/theme";
import { TAB_SCREEN, track } from "../../lib/usage";

export default function TabLayout() {
  const reduce = useReduceMotion();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenListeners={({ route }) => ({ focus: () => TAB_SCREEN[route.name] && track(`view_app:${TAB_SCREEN[route.name]}`) })}
      screenOptions={{
        headerShown: false,
        // A short directional slide shows which way you moved between tabs; Reduce Motion crossfades instead
        animation: reduce ? "fade" : "shift",
        sceneStyle: { backgroundColor: color.void },
      }}
    >
      <Tabs.Screen name="(analyze)" options={{ title: "Scan", tabBarIcon: ({ color: c }) => <Icon ios="shield.lefthalf.filled" material="shield" color={c} size={22} /> }} />
      <Tabs.Screen name="(history)" options={{ title: "History", tabBarIcon: ({ color: c }) => <Icon ios="clock.arrow.circlepath" material="history" color={c} size={22} /> }} />
      <Tabs.Screen name="(compare)" options={{ title: "Compare", tabBarIcon: ({ color: c }) => <Icon ios="square.split.2x1" material="compare" color={c} size={22} /> }} />
      <Tabs.Screen name="(message)" options={{ title: "Message", tabBarIcon: ({ color: c }) => <Icon ios="doc.text.magnifyingglass" material="find_in_page" color={c} size={22} /> }} />
      <Tabs.Screen name="(learn)" options={{ title: "Learn", tabBarIcon: ({ color: c }) => <Icon ios="book" material="menu_book" color={c} size={22} /> }} />
    </Tabs>
  );
}
