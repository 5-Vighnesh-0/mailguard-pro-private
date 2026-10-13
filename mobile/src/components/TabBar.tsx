import * as Haptics from "expo-haptics";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { DURATION, EASE_OUT, useReduceMotion } from "../lib/motion";
import { alpha, color, font, isWeb } from "../lib/theme";

/**
 * The tab bar: five equal slots and one teal pill that glides to the active tab
 * (transform only, native driver). Reduce Motion moves it without the glide.
 * It sits above the home indicator via the navigator's safe-area insets.
 */
export function TabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const reduce = useReduceMotion();
  const [w, setW] = useState(0);
  const [x] = useState(() => new Animated.Value(state.index));
  const slot = w / state.routes.length;

  useEffect(() => {
    if (reduce) return x.setValue(state.index);
    Animated.timing(x, { toValue: state.index, duration: DURATION.state + 80, easing: EASE_OUT, useNativeDriver: !isWeb }).start();
  }, [state.index, reduce, x]);

  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <View style={s.row} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
        {w > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[s.pill, { width: slot - 12, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [6, 6 + slot] }) }] }]}
          />
        )}
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key];
          const focused = state.index === i;
          const label = typeof options.title === "string" ? options.title : route.name;
          const tint = focused ? color.accentSoft : color.inkDim;
          const onPress = () => {
            const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) {
              if (!isWeb) Haptics.selectionAsync().catch(() => {});
              navigation.navigate(route.name, route.params);
            }
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
              style={s.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              testID={`tab-${label}`}
            >
              {options.tabBarIcon?.({ focused, color: tint, size: 22 })}
              <Text style={[s.label, { color: focused ? color.ink : color.inkDim }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { backgroundColor: "rgba(9,19,35,0.97)", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.lineStrong, paddingTop: 6 },
  row: { flexDirection: "row", width: "100%", maxWidth: 620, alignSelf: "center" },
  pill: { position: "absolute", left: 0, top: 2, bottom: 2, borderRadius: 16, backgroundColor: alpha(color.accent, 0.13), borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(color.accent, 0.35) },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 3, paddingVertical: 5 },
  label: { ...font.bodySemi, fontSize: 11, lineHeight: 14 },
});
