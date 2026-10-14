import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { Asset } from "expo-asset";
import { useVideoPlayer, VideoView, type VideoSource } from "expo-video";
import Svg, { Path } from "react-native-svg";
import { EASE_OUT, useReduceMotion } from "../lib/motion";
import { alpha, color, font, gradient, isWeb, type } from "../lib/theme";

/** One generated photograph per tab (Higgsfield z_image, 9:16, black ground + lime light). Scan's is the globe clip's first frame. */
export const STAGE = {
  scan: require("../../assets/stage/scan-globe.webp"),
  history: require("../../assets/stage/history.webp"),
  compare: require("../../assets/stage/compare.webp"),
  message: require("../../assets/stage/message.webp"),
  learn: require("../../assets/stage/learn.webp"),
} satisfies Record<string, ImageSourcePropType>;
/** The Scan hero's backdrop: the globe turning, sparks along the network (a full 360° turn; the end blends into the start over 0.4 s). */
export const GLOBE_VIDEO = require("../../assets/stage/globe.mp4");
const STAGE_ASPECT = 9 / 16;

const native = !isWeb;
const clamp = "clamp" as const;

/**
 * A tab's opening, in planes that move at different rates as you scroll:
 * the photograph (slow, zooming), a lime haze (drifting the other way), and the copy (fast,
 * fading). The stage word (or a `headline` in its place) is the screen's real heading, set huge in Archivo Black and
 * sized to the width. Transform and opacity only, so it runs on the UI thread.
 * Place it first in the scroll content; `bleed` is that content's side padding.
 */
export function StageHero({ image, video, word, headline, top, eyebrow, lead, scrollY, height, focusY = 0.35, bleed = 20, children }: { image: ImageSourcePropType; video?: VideoSource; word: string; headline?: ReactNode; top?: ReactNode; eyebrow?: string; lead?: string; scrollY?: Animated.Value; height?: number; focusY?: number; bleed?: number; children?: ReactNode }) {
  const { width, height: screenH } = useWindowDimensions();
  const reduce = useReduceMotion();
  const h = height ?? Math.round(Math.min(560, screenH * 0.58));
  const w = Math.min(width, 620 + 2 * bleed);
  // photo is cropped like object-fit: cover, `focusY` choosing which band stays in frame
  const ph = Math.max(h * 1.15, w / STAGE_ASPECT);
  const pw = ph * STAGE_ASPECT;
  // Archivo Black runs ~0.72 em a letter; +0.5 for the full stop
  const big = Math.min(124, (w - 2 * bleed) / ((word.length + 0.5) * 0.72));
  const on = scrollY && !reduce;
  const photo = on
    ? [
        { translateY: scrollY.interpolate({ inputRange: [-200, 0, h], outputRange: [-60, 0, h * 0.42], extrapolate: clamp }) },
        { scale: scrollY.interpolate({ inputRange: [-200, 0, h], outputRange: [1.25, 1.04, 1.16], extrapolate: clamp }) },
      ]
    : [{ scale: 1.04 }];
  const haze = on ? [{ translateY: scrollY.interpolate({ inputRange: [0, h], outputRange: [0, -h * 0.25], extrapolate: clamp }) }] : [];
  const copy = on
    ? {
        opacity: scrollY.interpolate({ inputRange: [h * 0.2, h * 0.75], outputRange: [1, 0], extrapolate: clamp }),
        transform: [{ translateY: scrollY.interpolate({ inputRange: [0, h], outputRange: [0, -70], extrapolate: clamp }) }],
      }
    : null;
  const wordMove = on ? { transform: [{ translateX: scrollY.interpolate({ inputRange: [0, h], outputRange: [0, -w * 0.18], extrapolate: clamp }) }] } : null;

  return (
    <View style={{ marginHorizontal: -bleed, minHeight: h, justifyContent: "flex-end", paddingHorizontal: bleed, paddingBottom: 20 }}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, overflow: "hidden" }}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: photo }]}>
          <Image source={image} accessible={false} style={{ position: "absolute", width: pw, height: ph, left: (w - pw) / 2, top: -(ph - h) * focusY }} />
          {/* the still stays underneath: it shows while the clip loads, and alone under Reduce Motion */}
          {video && !reduce ? <LoopVideo source={video} style={{ position: "absolute", width: pw, height: ph, left: (w - pw) / 2, top: -(ph - h) * focusY }} /> : null}
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: haze }, gradient(`radial-gradient(ellipse 70% 45% at 85% 20%, ${alpha(color.accent, 0.16)} 0%, ${alpha(color.accent, 0)} 100%)`)]} />
        <View style={[StyleSheet.absoluteFill, gradient(`linear-gradient(0deg, ${color.void} 0%, ${alpha(color.void, 0.88)} 34%, ${alpha(color.void, 0)} 70%, ${alpha(color.void, 0.15)} 100%)`)]} />
      </View>
      {top ? <View style={{ position: "absolute", top: 8, left: bleed, right: bleed }}>{top}</View> : null}
      <Animated.View style={copy}>
        {eyebrow ? <Text style={s.eyebrow}>{eyebrow}</Text> : null}
        {headline ?? (
          <Animated.Text style={[s.word, { fontSize: big, lineHeight: big * 0.92 }, wordMove]} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header" accessibilityLabel={word}>
            {word}
            <Text style={{ color: color.accent }}>.</Text>
          </Animated.Text>
        )}
        {lead ? <Text style={s.lead}>{lead}</Text> : null}
        {children}
      </Animated.View>
    </View>
  );
}

/** A muted, looping, control-less clip used as a backdrop (expo-video; works in Expo Go). */
function LoopVideo({ source, style }: { source: VideoSource; style: StyleProp<ViewStyle> }) {
  // iOS can't open a bundled clip from the dev server's extension-less URL ("Cannot Open"), so a
  // require()d clip is first copied to a local .mp4 file; URLs and objects pass straight through
  const [local, setLocal] = useState<VideoSource>(null);
  useEffect(() => {
    if (typeof source !== "number") return;
    let alive = true;
    Asset.fromModule(source)
      .downloadAsync()
      .then((a) => alive && setLocal({ uri: a.localUri ?? a.uri }))
      .catch(() => {}); // no clip: the still image underneath stays
    return () => {
      alive = false;
    };
  }, [source]);
  const player = useVideoPlayer(typeof source === "number" ? local : source, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  // play() before the clip has loaded is ignored on some platforms (the web): retry once it's ready
  useEffect(() => {
    const sub = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay" && !player.playing) player.play();
    });
    return () => sub.remove();
  }, [player]);
  return <VideoView player={player} style={style} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} pointerEvents="none" />;
}

/**
 * A paragraph read under the scroll: each word lights from dim to full ink as it passes
 * the middle of the screen (the "reading" reveal). Must be a direct child of the scroll
 * content so it can measure its own offset. Reduce Motion shows it lit.
 */
export function ScrollWords({ text, scrollY, accent = [], style }: { text: string; scrollY: Animated.Value; accent?: string[]; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const { height } = useWindowDimensions();
  const [y, setY] = useState<number | null>(null);
  const words = text.split(" ");
  const start = (y ?? 0) - height * 0.75;
  const span = height * 0.45;
  return (
    <View style={[s.words, style]} onLayout={(e) => setY(e.nativeEvent.layout.y)} accessible accessibilityLabel={text}>
      {words.map((w, i) => {
        const at = start + (i / words.length) * span;
        const lit = y == null || reduce ? 1 : scrollY.interpolate({ inputRange: [at, at + span / words.length + 20], outputRange: [0.18, 1], extrapolate: clamp });
        return (
          <Animated.Text key={i} style={[s.wordsText, accent.includes(w.replace(/[.,]/g, "")) && { color: color.accent }, { opacity: lit }]}>
            {w}{" "}
          </Animated.Text>
        );
      })}
    </View>
  );
}

const SHIELD = "M12 2.2 4 5.3v6.2c0 5 3.4 8.9 8 10.3 4.6-1.4 8-5.3 8-10.3V5.3L12 2.2Z";
const CHECK = "M8.2 12.2l2.6 2.6 5-5.4";
const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The MailGuard mark, alive. It leans toward a finger or cursor moving over it and its glow
 * swells; hovering sends a ring out; each tap plays the next of three moves (flip, stamp,
 * scan sweep) and redraws the check. Idle, it breathes. Reduce Motion keeps only the redraw.
 */
export function LiveMark({ size = 40 }: { size?: number }) {
  const reduce = useReduceMotion();
  const [tilt] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [glow] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(0));
  const [move] = useState(() => new Animated.Value(0));
  const [sweep] = useState(() => new Animated.Value(0));
  const [draw] = useState(() => new Animated.Value(1));
  const [breath] = useState(() => new Animated.Value(0));
  const [kind, setKind] = useState(0);
  const next = useRef(0);

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(breath, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduce]);

  const lean = (x: number, y: number) => {
    if (reduce) return;
    // -1..1 from the centre, so the mark tips toward the pointer
    tilt.setValue({ x: Math.max(-1, Math.min(1, (x / size) * 2 - 1)), y: Math.max(-1, Math.min(1, (y / size) * 2 - 1)) });
  };
  const settle = () => {
    Animated.spring(tilt, { toValue: { x: 0, y: 0 }, useNativeDriver: native, speed: 14, bounciness: 10 }).start();
    Animated.timing(glow, { toValue: 0, duration: 300, useNativeDriver: native }).start();
  };
  const wake = () => {
    Animated.timing(glow, { toValue: 1, duration: 200, useNativeDriver: native }).start();
    if (reduce) return;
    ring.setValue(0);
    Animated.timing(ring, { toValue: 1, duration: 700, easing: EASE_OUT, useNativeDriver: native }).start();
  };
  const play = () => {
    const k = next.current++ % 3;
    setKind(k);
    draw.setValue(0);
    Animated.timing(draw, { toValue: 1, duration: 520, delay: 160, easing: EASE_OUT, useNativeDriver: false }).start();
    if (reduce) return;
    move.setValue(0);
    sweep.setValue(0);
    Animated.parallel([
      Animated.timing(move, { toValue: 1, duration: k === 1 ? 520 : 700, easing: k === 1 ? Easing.out(Easing.back(3)) : EASE_OUT, useNativeDriver: native }),
      k === 2 ? Animated.timing(sweep, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: native }) : Animated.delay(0),
    ]).start();
  };

  const moves = [
    [{ rotateY: move.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }],
    [{ scale: move.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 1.45, 1] }) }, { rotate: move.interpolate({ inputRange: [0, 0.35, 1], outputRange: ["0deg", "-14deg", "0deg"] }) }],
    [{ scale: move.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.92, 1] }) }],
  ][kind];

  return (
    <Pressable
      onPress={play}
      onHoverIn={wake}
      onHoverOut={settle}
      onPressIn={(e) => (wake(), lean(e.nativeEvent.locationX, e.nativeEvent.locationY))}
      onPressOut={settle}
      onPointerMove={(e) => lean(e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
      onTouchMove={(e) => lean(e.nativeEvent.locationX, e.nativeEvent.locationY)}
      hitSlop={10}
      accessibilityRole="image"
      accessibilityLabel="MailGuard"
      accessibilityHint="Tap to animate the logo"
      style={{ width: size, height: size }}
    >
      {/* the glow is its own plane: shadow props can't run on the native driver */}
      <Animated.View pointerEvents="none" style={[s.halo, { width: size, height: size, borderRadius: size / 2, opacity: Animated.add(glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }), breath.interpolate({ inputRange: [0, 1], outputRange: [0, 0.15] })), transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1.1, 1.5] }) }] }]} />
      <Animated.View pointerEvents="none" style={[s.ring, { width: size, height: size, borderRadius: size * 0.32, opacity: ring.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.8, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }]} />
      <Animated.View
        pointerEvents="none"
        style={[
          s.mark,
          { width: size, height: size, borderRadius: size * 0.32 },
          {
            transform: [
              { perspective: 300 },
              { rotateX: tilt.y.interpolate({ inputRange: [-1, 1], outputRange: ["18deg", "-18deg"] }) },
              { rotateY: tilt.x.interpolate({ inputRange: [-1, 1], outputRange: ["-18deg", "18deg"] }) },
              { scale: Animated.add(glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }), breath.interpolate({ inputRange: [0, 1], outputRange: [0, 0.03] })) },
              ...moves,
            ],
          },
        ]}
      >
        <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24">
          <Path d={SHIELD} fill={color.accentInk} />
          <AnimatedPath d={CHECK} stroke={color.accent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={12} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [12, 0] })} />
        </Svg>
        <Animated.View style={[s.sweep, { height: size, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-size, size * 1.4] }) }, { rotate: "18deg" }] }]} />
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  eyebrow: { ...type.label, color: color.accent, marginBottom: 8 },
  word: { ...font.black, color: color.ink, letterSpacing: -2, includeFontPadding: false },
  lead: { ...type.body, color: color.inkMuted, marginTop: 10, maxWidth: 520 },
  words: { flexDirection: "row", flexWrap: "wrap" },
  wordsText: { ...font.display, fontSize: 26, lineHeight: 31, letterSpacing: -0.6, color: color.ink },
  mark: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: color.accent },
  halo: { position: "absolute", left: 0, top: 0, backgroundColor: alpha(color.accent, 0.12), ...gradient(`radial-gradient(circle, ${alpha(color.accent, 0.55)} 0%, ${alpha(color.accent, 0)} 70%)`) },
  ring: { position: "absolute", left: 0, top: 0, borderWidth: 2, borderColor: color.accent },
  sweep: { position: "absolute", top: 0, left: 0, width: 10, backgroundColor: "rgba(255,255,255,0.55)" },
});
