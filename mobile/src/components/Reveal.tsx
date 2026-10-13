import { useEffect, useState, type ReactNode } from "react";
import { Animated, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { isWeb } from "../lib/theme";
import { DURATION, EASE_OUT, STAGGER, useReduceMotion } from "../lib/motion";

/** Space the tab bar takes at the bottom, so a section counts as "in view" above it. */
const TAB_BAR = 80;

/**
 * A list item's one-time arrival: rises 10 pt and fades in, staggered by its
 * position (capped). With Reduce Motion it only fades, quickly.
 *
 * Given the screen's `scrollY`, it instead rises in as it scrolls into view (driven by
 * the scroll position on the UI thread). That mode measures its own offset, so it must
 * be a direct child of the scroll content; under Reduce Motion it is simply shown.
 */
export function Reveal({ index = 0, children, style, scrollY }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle>; scrollY?: Animated.Value }) {
  const reduce = useReduceMotion();
  const { height } = useWindowDimensions();
  const [t] = useState(() => new Animated.Value(scrollY ? 1 : 0));
  const [y, setY] = useState<number | null>(null);
  useEffect(() => {
    if (scrollY) return;
    Animated.timing(t, {
      toValue: 1,
      duration: reduce ? 160 : DURATION.enter,
      delay: reduce ? 0 : Math.min(index, STAGGER.maxItems) * STAGGER.step,
      easing: EASE_OUT,
      useNativeDriver: !isWeb,
    }).start();
  }, [t, index, reduce, scrollY]);

  if (scrollY) {
    const edge = (y ?? 0) - (height - TAB_BAR);
    const p = y == null || reduce ? null : scrollY.interpolate({ inputRange: [edge, edge + 120], outputRange: [0, 1], extrapolate: "clamp" });
    return (
      <Animated.View
        onLayout={(e) => setY(e.nativeEvent.layout.y)}
        style={[style, p && { opacity: p, transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }] }]}
      >
        {children}
      </Animated.View>
    );
  }
  const rise = reduce ? 0 : 10;
  return <Animated.View style={[style, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>{children}</Animated.View>;
}
