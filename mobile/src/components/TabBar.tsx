import * as Haptics from "expo-haptics";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { DURATION, EASE_OUT, useReduceMotion } from "../lib/motion";
import { color, font, isWeb } from "../lib/theme";

/**
 * The tab bar: a floating capsule, five equal slots and one solid lime pill that glides to the active tab
 * (transform only, native driver). Reduce Motion moves it without the glide.
 * It sits above the home indicator via the navigator's safe-area insets.
 */
export function TabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const reduce = useReduceMotion();
  const [w, setW] = useState(0);
  const [x] = useState(() => new Animated.Value(state.index));
  const slot = (w - 8) / state.routes.length; // inside the capsule's 4 pt padding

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
            style={[s.pill, { width: slot, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [4, 4 + slot] }) }] }]}
          />
        )}
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key];
          const focused = state.index === i;
          const label = typeof options.title === "string" ? options.title : route.name;
          const tint = focused ? color.accentInk : color.inkDim;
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
              <Text style={[s.label, { color: focused ? color.accentInk : color.inkDim }]} numberOfLines={1}>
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
  bar: { backgroundColor: color.void, paddingTop: 6, paddingHorizontal: 12 },
  // a floating dark capsule; the active tab is a solid lime pill inside it
  row: { flexDirection: "row", width: "100%", maxWidth: 560, alignSelf: "center", padding: 4, borderRadius: 30, backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  pill: { position: "absolute", left: 0, top: 4, bottom: 4, borderRadius: 26, backgroundColor: color.accent },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 3, paddingVertical: 5 },
  label: { ...font.bodySemi, fontSize: 11, lineHeight: 14 },
});
