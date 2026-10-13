import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { color, font, radius } from "../lib/theme";

const LENGTH = 6;

/**
 * Six boxes over one real input: typing, paste and iOS one-time-code
 * autofill (from Mail) all work, and screen readers see a single field.
 */
export function CodeInput({ value, onChange, onComplete, error }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; error?: boolean }) {
  const ref = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={s.row} accessible={false}>
      {Array.from({ length: LENGTH }, (_, i) => {
        const active = focused && (i === value.length || (i === LENGTH - 1 && value.length === LENGTH));
        return (
          <View key={i} style={[s.box, active && s.boxActive, error && s.boxError]}>
            <Text style={s.digit}>{value[i] ?? ""}</Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => {
          const v = t.replace(/\D/g, "").slice(0, LENGTH);
          onChange(v);
          if (v.length === LENGTH) onComplete?.(v);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={LENGTH}
        caretHidden
        style={s.hidden}
        accessibilityLabel="6-digit code"
      />
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, justifyContent: "space-between" },
  box: { flex: 1, height: 56, borderRadius: radius.control, alignItems: "center", justifyContent: "center", backgroundColor: "#000000", borderWidth: 1, borderColor: color.lineStrong },
  boxActive: { borderColor: color.accentSoft, backgroundColor: "rgba(212,255,63,0.08)" },
  boxError: { borderColor: color.fail },
  digit: { ...font.mono, fontSize: 24, color: color.ink },
  hidden: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: "transparent" },
});
