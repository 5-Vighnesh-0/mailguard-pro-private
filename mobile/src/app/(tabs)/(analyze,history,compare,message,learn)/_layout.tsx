import { Stack } from "expo-router";
import { color, font } from "../../../lib/theme";

// Each tab owns a stack, so a report or lesson opens inside the current tab and the tab bar stays put.
// Links from outside the app open under the alphabetically first group, so Scan's group is "(analyze)".
export const unstable_settings = {
  anchor: "index",
  history: { anchor: "history" },
  compare: { anchor: "compare" },
  message: { anchor: "message" },
  learn: { anchor: "learn" },
};

const ROOTS = { "(analyze)": "index", "(history)": "history", "(compare)": "compare", "(message)": "message", "(learn)": "learn" } as const;

export default function TabStack({ segment }: { segment: keyof typeof ROOTS }) {
  return (
    <Stack
      screenOptions={{
        // Translucent header over each screen's aurora (blurred on iOS), no seam
        headerTransparent: true,
        headerBlurEffect: "systemChromeMaterialDark",
        headerStyle: { backgroundColor: "rgba(0,0,0,0.72)" },
        headerTintColor: color.accentSoft,
        headerTitleStyle: { ...font.display, fontSize: 17, color: color.ink },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: color.void },
      }}
    >
      <Stack.Screen name={ROOTS[segment]} options={{ headerShown: false }} />
      <Stack.Screen name="results/[domain]" options={{ title: "Report" }} />
      <Stack.Screen name="learn/[id]" options={{ title: "Learn" }} />
      <Stack.Screen name="verdict" options={{ title: "Verdict" }} />
    </Stack>
  );
}
