import { useEffect, useState, type RefObject } from "react";
import * as Haptics from "expo-haptics";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { cleanDomain } from "../lib/api";
import { color, font, isWeb } from "../lib/theme";
import { Icon } from "./Icon";
import { Tap } from "./ui";

/**
 * Domain input and Analyze button in one capsule, with a light orbiting its
 * border (same design as the website's search bar). The light is a rotating
 * square with two coloured wedges, clipped so only a 1.5px ring shows.
 */
export function SearchCapsule({ onSubmit, autoFocus, inputRef }: { onSubmit: (domain: string) => void; autoFocus?: boolean; inputRef?: RefObject<TextInput | null> }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [spin] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: !isWeb }));
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => !reduce && loop.start());
    return () => loop.stop();
  }, [spin]);

  useEffect(() => {
    Animated.timing(glow, { toValue: focused ? 1 : 0.6, duration: 250, useNativeDriver: !isWeb }).start();
  }, [focused, glow]);

  const cleaned = cleanDomain(value);
  const preview = cleaned && cleaned !== value.trim() ? cleaned : null;

  const submit = () => {
    const fail = (msg: string) => {
      if (!isWeb) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(msg);
    };
    if (!value.trim()) return fail("Enter a domain like yourcompany.com");
    if (!cleaned) return fail(`“${value.trim()}” doesn’t look like a domain. Try yourcompany.com`);
    setError(null);
    onSubmit(cleaned);
  };

  const side = Math.max(box.w, box.h) * 1.5;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  return (
    <View>
      <View style={[s.shell, error && { backgroundColor: "rgba(248,113,113,0.5)" }]} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {side > 0 && !error && (
          <Animated.View
            pointerEvents="none"
            style={{ position: "absolute", width: side, height: side, left: (box.w - side) / 2, top: (box.h - side) / 2, opacity: glow, transform: [{ rotate }] }}
          >
            <View style={[s.wedge, { backgroundColor: color.accent }]} />
            <View style={[s.wedge, { backgroundColor: color.accentSoft, transform: [{ rotate: "40deg" }], opacity: 0.85 }]} />
          </Animated.View>
        )}
        <View style={s.inner}>
          <Icon ios="globe" material="language" size={18} color={color.accentSoft} />
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(t) => {
              setValue(t);
              setError(null);
            }}
            onSubmitEditing={submit}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus={autoFocus}
            placeholder="yourcompany.com"
            placeholderTextColor={color.inkDim}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            style={s.input}
            accessibilityLabel="Domain to analyze"
          />
          {!!value && (
            <Pressable onPress={() => setValue("")} hitSlop={14} accessibilityRole="button" accessibilityLabel="Clear">
              <Icon ios="xmark.circle.fill" material="close" size={16} color={color.inkDim} />
            </Pressable>
          )}
          <Tap onPress={submit} style={s.button} accessibilityRole="button" accessibilityLabel="Analyze domain">
            <Text style={s.buttonText}>Analyze</Text>
            <View style={s.buttonDisk}>
              <Icon ios="arrow.right" material="arrow_forward" size={13} color={color.accent} />
            </View>
          </Tap>
        </View>
      </View>
      {error ? (
        <Text style={s.error}>{error}</Text>
      ) : preview ? (
        <Text style={s.preview}>
          Will scan <Text style={{ color: color.accentSoft, ...font.mono }}>{preview}</Text>
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  shell: {
    borderRadius: 30,
    padding: 1.5,
    overflow: "hidden",
    backgroundColor: "rgba(232,240,210,0.16)",
    shadowColor: "#000000",
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  // Top-right quarter of the rotating square: sweeps the border as it turns
  wedge: { position: "absolute", left: "50%", top: 0, width: "50%", height: "50%", transformOrigin: "0% 100%" },
  inner: { flexDirection: "row", alignItems: "center", gap: 10, height: 60, paddingLeft: 16, paddingRight: 6, borderRadius: 28.5, backgroundColor: color.deep },
  // minWidth 0: without it a web TextInput keeps its intrinsic width and pushes the button out
  input: { flex: 1, minWidth: 0, height: "100%", color: color.ink, fontSize: 16, ...font.mono },
  // same as the website's .btn-primary: lime glow under it and a dark key edge along the bottom
  button: { flexDirection: "row", alignItems: "center", gap: 8, height: 48, paddingLeft: 16, paddingRight: 6, borderRadius: 24, backgroundColor: color.accent, boxShadow: "0 10px 28px -12px rgba(212,255,63,0.6), inset 0 -2px 0 rgba(0,0,0,0.16)" },
  buttonText: { color: color.accentInk, fontSize: 15, ...font.display, letterSpacing: -0.2 },
  buttonDisk: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: color.accentInk },
  error: { color: color.fail, fontSize: 13, ...font.body, marginTop: 10 },
  preview: { color: color.inkMuted, fontSize: 13, ...font.body, marginTop: 10 },
});
