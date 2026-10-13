import { StyleSheet, View } from "react-native";
import { gradient } from "../lib/theme";

/**
 * A faint teal light falling from the top edge onto the navy ground
 * (static native radial gradient, no per-frame work). `accent` strengthens it.
 */
export function Aurora({ accent = 0 }: { accent?: number }) {
  const v = (0.13 + accent * 0.04).toFixed(2);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          StyleSheet.absoluteFill,
          gradient(
            [
              `radial-gradient(ellipse 110% 38% at 50% 0%, rgba(45,212,191,${v}) 0%, rgba(45,212,191,0) 100%)`,
            ].join(", "),
          ),
        ]}
      />
    </View>
  );
}
