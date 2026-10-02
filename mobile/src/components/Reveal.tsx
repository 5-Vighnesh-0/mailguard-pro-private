import { useEffect, useState, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { isWeb } from "../lib/theme";
import { DURATION, EASE_OUT, STAGGER, useReduceMotion } from "../lib/motion";

/**
 * A list item's one-time arrival: rises 10 pt and fades in, staggered by its
 * position (capped). With Reduce Motion it only fades, quickly.
 */
export function Reveal({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(t, {
      toValue: 1,
      duration: reduce ? 160 : DURATION.enter,
      delay: reduce ? 0 : Math.min(index, STAGGER.maxItems) * STAGGER.step,
      easing: EASE_OUT,
      useNativeDriver: !isWeb,
    }).start();
  }, [t, index, reduce]);
  const rise = reduce ? 0 : 10;
  return <Animated.View style={[style, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>{children}</Animated.View>;
}
