import { JetBrainsMono_400Regular, JetBrainsMono_600SemiBold } from "@expo-google-fonts/jetbrains-mono";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { restoreSession } from "../lib/account";
import { color } from "../lib/theme";

// Keep the splash up until the data font is ready, so records never flash in a fallback face
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 250 });

// expo-router renders this when a route throws
export { ErrorBoundary } from "expo-router";

export default function RootLayout() {
  const [loaded, error] = useFonts({
    JetBrainsMono_400Regular,
    JetBrainsMono_600SemiBold,
  });

  useEffect(() => {
    restoreSession();
  }, []);

  useEffect(() => {
    if (loaded || error) SplashScreen.hide();
  }, [loaded, error]);

  // A font failing to load falls back to the system face rather than blocking the app
  if (!loaded && !error) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.void } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="account" options={{ presentation: "modal" }} />
        {(["privacy", "terms"] as const).map((name) => (
          <Stack.Screen
            key={name}
            name={name}
            options={{ headerShown: true, title: "", headerStyle: { backgroundColor: color.void }, headerTintColor: color.accentSoft, headerShadowVisible: false, headerBackButtonDisplayMode: "minimal" }}
          />
        ))}
      </Stack>
    </>
  );
}
