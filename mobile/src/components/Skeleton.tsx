import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { useReduceMotion } from "../lib/motion";
import { color, gradient, isWeb } from "../lib/theme";

/** Placeholder in the shape of the content it stands for, with a slow light sweep while loading. */
export function Skeleton({ width = "100%", height = 14, radius = 6, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [x] = useState(() => new Animated.Value(0));
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: !isWeb }));
    loop.start();
    return () => loop.stop();
  }, [x, reduce]);
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: radius, backgroundColor: color.surfaceHigh, overflow: "hidden" }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {w > 0 && !reduce && (
        <Animated.View
          style={[
            s.band,
            { width: w * 0.6 },
            gradient("linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0) 100%)"),
            { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.6, w] }) }] },
          ]}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({ band: { position: "absolute", top: 0, bottom: 0, left: 0 } });
