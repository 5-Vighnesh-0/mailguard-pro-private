import { Archivo_700Bold, Archivo_800ExtraBold, Archivo_900Black } from "@expo-google-fonts/archivo";
import { JetBrainsMono_400Regular, JetBrainsMono_600SemiBold } from "@expo-google-fonts/jetbrains-mono";
import { useFonts } from "expo-font";
import { ErrorBoundary as RouterErrorBoundary, Stack, type ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { Walkthrough } from "../components/Walkthrough";
import { restoreSession } from "../lib/account";
import { listenForErrors, reportError } from "../lib/reportError";
import { loadWalkthrough, useWalkthrough } from "../lib/onboarding";
import { color } from "../lib/theme";

// Dev-only, web-only noise from libraries (Reanimated, Gesture Handler, Screens, Expo Router) passing the
// native-only collapsable={false} to HTML elements. Harmless; dropped so real errors stay visible.
// (LogBox.ignoreLogs is a no-op on web, where Expo's overlay shows console.error directly.)
if (__DEV__ && Platform.OS === "web") {
  const error = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("non-boolean attribute") && args.includes("collapsable")) return;
    error(...args);
  };
}

// Keep the splash up until the data font is ready, so records never flash in a fallback face
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 250 });

listenForErrors();

/** expo-router renders this when a route throws: report it, then show the standard retry screen. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  useEffect(() => reportError(props.error), [props.error]);
  return <RouterErrorBoundary {...props} />;
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Archivo_700Bold,
    Archivo_800ExtraBold,
    Archivo_900Black,
    JetBrainsMono_400Regular,
    JetBrainsMono_600SemiBold,
  });

  const walkthrough = useWalkthrough();

  useEffect(() => {
    restoreSession();
    loadWalkthrough();
  }, []);

  const ready = (loaded || !!error) && walkthrough !== null;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  // A font failing to load falls back to the system face rather than blocking the app
  if (!ready) return null;

  return (
    <View style={{ flex: 1, backgroundColor: color.void }}>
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
      {/* First launch: the walkthrough covers the app until it is finished or skipped */}
      {walkthrough && <Walkthrough />}
    </View>
  );
}
