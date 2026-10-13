import { useEffect, useState } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { useReduceMotion } from "../lib/motion";
import { gradient, isWeb } from "../lib/theme";

const SHIELD = require("../../assets/plates/hero-shield.png");
const SIZE = 206;
// The plate's body inside its 206 pt box (measured from the image's alpha): the beam stays on the metal
const BODY = { x: 49, y: 33, w: 100, h: 128 };

/**
 * The report's shield, waiting: dimmed, in the exact spot the verdict will play,
 * while a blue scan line sweeps down its body. When the report arrives the lit
 * plate takes over in place, so scanning and verdict read as one object.
 */
export function ScanShield() {
  const reduce = useReduceMotion();
  const [sweep] = useState(() => new Animated.Value(0));
  const [breathe] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduce) return;
    const native = !isWeb;
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }),
        Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: native }),
        Animated.delay(250),
      ]),
    );
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breathe, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [sweep, breathe, reduce]);

  return (
    <View style={s.stage} accessible={false}>
      <Animated.View
        pointerEvents="none"
        style={[
          s.glow,
          gradient("radial-gradient(circle 150px at 50% 50%, rgba(212,255,63,0.26) 0%, rgba(212,255,63,0.06) 55%, rgba(212,255,63,0) 100%)"),
          { opacity: reduce ? 0.8 : breathe.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
        ]}
      />
      <View style={s.box}>
        <Image source={SHIELD} style={[s.shield, { opacity: 0.32 }]} resizeMode="contain" />
        {!reduce && (
          <View pointerEvents="none" style={s.body}>
            {/* A bright line with a soft glow, fading out at both ends, moving top to bottom */}
            <Animated.View
              style={[
                s.beam,
                {
                  opacity: sweep.interpolate({ inputRange: [0, 0.08, 0.92, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, BODY.h] }) }],
                },
              ]}
            >
              <View style={[s.glowLine, gradient("linear-gradient(90deg, rgba(227,255,128,0) 0%, rgba(227,255,128,0.35) 50%, rgba(227,255,128,0) 100%)")]} />
              <View style={[s.line, gradient("linear-gradient(90deg, rgba(236,255,170,0) 0%, rgba(246,255,220,1) 50%, rgba(236,255,170,0) 100%)")]} />
            </Animated.View>
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  stage: { height: 192, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 340, height: 340, top: (192 - 340) / 2, left: "50%", marginLeft: -170 },
  box: { width: SIZE, height: SIZE },
  shield: { width: SIZE, height: SIZE },
  // Wider than the body so the beam's faded ends sit off the metal; no clipping box to show
  body: { position: "absolute", left: BODY.x - 20, top: BODY.y, width: BODY.w + 40, height: BODY.h },
  beam: { position: "absolute", left: 0, right: 0, top: -5, height: 12, justifyContent: "center" },
  glowLine: { position: "absolute", left: 0, right: 0, height: 12 },
  line: { height: 2 },
});
