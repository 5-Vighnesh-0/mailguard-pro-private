import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { color, gradient, isWeb, radius } from "../lib/theme";

// Adapted from 21st.dev "Sign In Card" (jatin-yadav05): light beams chase each other
// around the card's edge. Here they're MailGuard blue and run on the native driver.
const RUN = 2500;
const PAUSE = 1000;
const STAGGER = 600;
const BEAM = 2;

export function BeamCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [beams] = useState(() => [0, 1, 2, 3].map(() => new Animated.Value(0)));
  const [still, setStill] = useState(false);

  useEffect(() => {
    let loops: Animated.CompositeAnimation[] = [];
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return setStill(true);
      loops = beams.map((v, i) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(i * STAGGER),
            Animated.timing(v, { toValue: 1, duration: RUN, easing: Easing.inOut(Easing.quad), useNativeDriver: !isWeb }),
            Animated.delay(PAUSE + (3 - i) * STAGGER),
            Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: !isWeb }),
          ]),
        ),
      );
      loops.forEach((l) => l.start());
    });
    return () => loops.forEach((l) => l.stop());
  }, [beams]);

  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const { w, h } = box;
  const horiz = gradient("linear-gradient(90deg, rgba(122,162,255,0) 0%, rgba(160,190,255,0.95) 50%, rgba(122,162,255,0) 100%)");
  const vert = gradient("linear-gradient(180deg, rgba(122,162,255,0) 0%, rgba(160,190,255,0.95) 50%, rgba(122,162,255,0) 100%)");
  const along = (v: Animated.Value, from: number, to: number) => v.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const fade = (v: Animated.Value) => v.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 0.9, 0.9, 0] });

  return (
    <View style={[s.card, style]} onLayout={onLayout}>
      {w > 0 && !still && (
        <View pointerEvents="none" style={s.edge}>
          {/* top: left → right */}
          <Animated.View style={[s.h, horiz, { width: w / 2, top: 0, opacity: fade(beams[0]), transform: [{ translateX: along(beams[0], -w / 2, w) }] }]} />
          {/* right: top → bottom */}
          <Animated.View style={[s.v, vert, { height: h / 2, right: 0, opacity: fade(beams[1]), transform: [{ translateY: along(beams[1], -h / 2, h) }] }]} />
          {/* bottom: right → left */}
          <Animated.View style={[s.h, horiz, { width: w / 2, bottom: 0, opacity: fade(beams[2]), transform: [{ translateX: along(beams[2], w, -w / 2) }] }]} />
          {/* left: bottom → top */}
          <Animated.View style={[s.v, vert, { height: h / 2, left: 0, opacity: fade(beams[3]), transform: [{ translateY: along(beams[3], h, -h / 2) }] }]} />
        </View>
      )}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.card + 4, padding: 12, backgroundColor: "rgba(15,17,21,0.85)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  edge: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.card + 4, overflow: "hidden" },
  h: { position: "absolute", left: 0, height: BEAM },
  v: { position: "absolute", top: 0, width: BEAM },
});
