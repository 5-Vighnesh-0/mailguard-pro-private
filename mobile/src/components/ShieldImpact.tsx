import * as Haptics from "expo-haptics";
import { useEffect, useId, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { ClipPath, Defs, Image as SvgImage, Path, Polygon, Rect } from "react-native-svg";
import { gradient, isWeb } from "../lib/theme";

/**
 * A forged email flies at the shield. Strong domains (A/B) deflect it and the
 * shield lights green; moderate ones (C) take the hit and crack; weak ones
 * (D/F) shatter and the email gets through. Coordinates are in the 206pt
 * shield box; the shield body spans roughly x 49-148, y 33-160.
 */
export type ImpactKind = "deflect" | "crack" | "shatter";

export const impactKind = (grade: string): ImpactKind => (grade === "A" || grade === "B" ? "deflect" : grade === "C" ? "crack" : "shatter");

const SHIELD = require("../../assets/plates/hero-shield.png");
const SIZE = 206;
const HIT = { x: 88, y: 78 }; // where the email lands, upper-left of the body
const FROM = { x: -165, y: -100 }; // offset of the email's start from HIT
const DELAY = 700; // let the shield rise first
const FLIGHT = 420;

// Four shards radiating from the impact point; together they tile the whole image.
const SHARDS = [
  { points: "88,78 95,58 104,40 112,0 206,0 206,98 132,96 112,84", to: { x: 38, y: -14, r: 16 } },
  { points: "88,78 112,84 132,96 206,98 206,206 100,206 96,130 84,104", to: { x: 30, y: 46, r: 24 } },
  { points: "88,78 84,104 96,130 100,206 0,206 0,70 56,80 70,74", to: { x: -32, y: 40, r: -20 } },
  { points: "88,78 70,74 56,80 0,70 0,0 112,0 104,40 95,58", to: { x: -40, y: -8, r: -14 } },
];

// Kept inside the shield's silhouette so no line floats over empty space.
const CRACKS = "M88 78 L95 58 L104 40 M88 78 L112 84 L132 96 L142 99 M88 78 L84 104 L96 130 L99 148 M88 78 L70 74 L56 80 M112 84 L118 70 M84 104 L70 112 M96 130 L108 138";

export function ShieldImpact({ grade, style }: { grade: string; style?: StyleProp<ViewStyle> }) {
  const kind = impactKind(grade);
  const id = useId().replace(/:/g, "");
  const [fly] = useState(() => new Animated.Value(0)); // 0 start → 1 at the shield
  const [after] = useState(() => new Animated.Value(0)); // 0 impact → 1 settled
  const [flash] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  const [flying, setFlying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const native = !isWeb;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        after.setValue(1); // show the outcome, skip the flight
        return;
      }
      setFlying(true);
      Animated.sequence([
        Animated.delay(DELAY),
        Animated.timing(fly, { toValue: 1, duration: FLIGHT, easing: Easing.in(Easing.quad), useNativeDriver: native }),
      ]).start(({ finished }) => {
        if (!finished || cancelled) return;
        if (!isWeb) {
          if (kind === "deflect") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
          else if (kind === "crack") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        }
        Animated.parallel([
          Animated.timing(after, { toValue: 1, duration: kind === "shatter" ? 900 : 650, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
          Animated.sequence([
            Animated.timing(flash, { toValue: 1, duration: 70, useNativeDriver: native }),
            Animated.timing(flash, { toValue: 0, duration: 380, useNativeDriver: native }),
          ]),
          kind === "crack"
            ? Animated.sequence([-7, 6, -4, 2, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 55, useNativeDriver: native })))
            : Animated.delay(0),
        ]).start(() => !cancelled && setFlying(false));
      });
    });
    return () => {
      cancelled = true;
    };
  }, [kind, fly, after, flash, shake]);

  // The email's path: in along a straight line, then away depending on the outcome.
  const exit = kind === "deflect" ? { x: -120, y: -150, r: -220 } : kind === "crack" ? { x: -14, y: 90, r: 70 } : { x: 190, y: 70, r: 10 };
  const mailStyle = {
    opacity: after.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.6, 0] }),
    transform: [
      { translateX: Animated.add(fly.interpolate({ inputRange: [0, 1], outputRange: [FROM.x, 0] }), after.interpolate({ inputRange: [0, 1], outputRange: [0, exit.x] })) },
      { translateY: Animated.add(fly.interpolate({ inputRange: [0, 1], outputRange: [FROM.y, 0] }), after.interpolate({ inputRange: [0, 1], outputRange: [0, exit.y] })) },
      { rotate: after.interpolate({ inputRange: [0, 1], outputRange: ["-12deg", `${exit.r - 12}deg`] }) },
    ],
  };

  return (
    <Animated.View style={[s.box, style]} accessible={false}>
      {kind === "deflect" && (
        <>
          {/* The shield lights up green once it has held */}
          <Animated.View pointerEvents="none" style={[s.greenGlow, { opacity: after }, gradient("radial-gradient(circle 120px at 50% 50%, rgba(80,230,120,0.5) 0%, rgba(52,199,89,0.16) 55%, rgba(52,199,89,0) 100%)")]} />
          <Animated.View
            pointerEvents="none"
            style={[s.ring, { opacity: after.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.9, 0] }), transform: [{ scale: after.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.6] }) }] }]}
          />
        </>
      )}

      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: shake }] }]}>
        {kind === "shatter" ? (
          SHARDS.map((sh, i) => (
            <Animated.View
              key={i}
              style={[
                StyleSheet.absoluteFill,
                {
                  opacity: after.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }),
                  transform: [
                    { translateX: after.interpolate({ inputRange: [0, 1], outputRange: [0, sh.to.x] }) },
                    { translateY: after.interpolate({ inputRange: [0, 1], outputRange: [0, sh.to.y] }) },
                    { rotate: after.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${sh.to.r}deg`] }) },
                  ],
                },
              ]}
            >
              <Svg width={SIZE} height={SIZE}>
                <Defs>
                  <ClipPath id={`${id}s${i}`}>
                    <Polygon points={sh.points} />
                  </ClipPath>
                </Defs>
                <SvgImage href={SHIELD} width={SIZE} height={SIZE} clipPath={`url(#${id}s${i})`} />
              </Svg>
            </Animated.View>
          ))
        ) : (
          <Svg width={SIZE} height={SIZE}>
            <SvgImage href={SHIELD} width={SIZE} height={SIZE} />
          </Svg>
        )}

        {kind === "crack" && (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: after.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1] }) }]}>
            <Svg width={SIZE} height={SIZE}>
              <Path d={CRACKS} stroke="rgba(0,0,0,0.65)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Path d={CRACKS} stroke="rgba(255,236,200,0.9)" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>

      {/* Impact flash at the point of contact */}
      <Animated.View pointerEvents="none" style={[s.flash, { opacity: flash, backgroundColor: kind === "deflect" ? "rgba(140,255,170,0.9)" : kind === "crack" ? "rgba(255,214,10,0.9)" : "rgba(255,69,58,0.9)" }]} />

      {flying && (
        <Animated.View pointerEvents="none" style={[s.mail, mailStyle]}>
          <View style={[s.trail, gradient("linear-gradient(90deg, rgba(255,69,58,0) 0%, rgba(255,69,58,0.55) 100%)")]} />
          <Svg width={34} height={26} viewBox="0 0 34 26">
            <Rect x={1} y={3} width={30} height={21} rx={4} fill="#ff453a" />
            <Path d="M3 6 L16 15 L29 6" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Rect x={24} y={0} width={10} height={10} rx={5} fill="#1a0000" stroke="#ff453a" strokeWidth={1.5} />
            <Path d="M29 2.6 L29 5.6 M29 7.4 L29 7.6" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  box: { width: SIZE, height: SIZE },
  greenGlow: { position: "absolute", width: 300, height: 300, left: (SIZE - 300) / 2, top: (SIZE - 300) / 2 },
  ring: { position: "absolute", width: 150, height: 150, left: (SIZE - 150) / 2, top: 22, borderRadius: 75, borderWidth: 2, borderColor: "rgba(52,199,89,0.9)" },
  flash: { position: "absolute", width: 28, height: 28, borderRadius: 14, left: HIT.x - 14, top: HIT.y - 14 },
  mail: { position: "absolute", left: HIT.x - 17, top: HIT.y - 13, width: 34, height: 26 },
  trail: { position: "absolute", width: 70, height: 4, borderRadius: 2, right: 26, top: 11, transform: [{ rotate: "31deg" }, { translateX: -6 }] },
});
