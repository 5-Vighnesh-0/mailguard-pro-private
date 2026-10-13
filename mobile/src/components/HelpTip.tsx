import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HELP, type HelpKey } from "../lib/help";
import { DURATION, EASE_OUT, useReduceMotion } from "../lib/motion";
import { openLearn } from "../lib/nav";
import { alpha, color, font, isWeb, radius, type } from "../lib/theme";
import { Icon } from "./Icon";
import { Tap } from "./ui";

/**
 * A small (i) next to a number or label. Tapping it opens a bottom sheet that explains
 * the thing in plain words, with a link to the full lesson where there is one.
 * The visible dot is 22 pt; the touch target is 44 pt.
 */
export function HelpTip({ topic, tone = color.inkDim }: { topic: HelpKey; tone?: string }) {
  const [open, setOpen] = useState(false);
  const h = HELP[topic];
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={11}
        style={({ pressed }) => [s.dot, { borderColor: alpha(color.accentSoft, 0.35) }, pressed && { backgroundColor: alpha(color.accent, 0.2) }]}
        accessibilityRole="button"
        accessibilityLabel={`What is ${h.title}?`}
        accessibilityHint="Opens a short explanation"
      >
        <Text style={[s.i, { color: tone === color.inkDim ? color.accentSoft : tone }]}>i</Text>
      </Pressable>
      <HelpSheet visible={open} onClose={() => setOpen(false)} title={h.title} body={h.body} learn={"learn" in h ? h.learn : undefined} />
    </>
  );
}

export function HelpSheet({ visible, onClose, title, body, learn }: { visible: boolean; onClose: () => void; title: string; body: string; learn?: string }) {
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) return t.setValue(0);
    Animated.timing(t, { toValue: 1, duration: reduce ? 0 : DURATION.enter, easing: EASE_OUT, useNativeDriver: !isWeb }).start();
    AccessibilityInfo.announceForAccessibility?.(`${title}. ${body}`);
  }, [visible, reduce, t, title, body]);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: t }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close explanation" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[s.sheet, { paddingBottom: insets.bottom + 18, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] }]}
      >
        <View style={s.grabber} />
        <View style={s.head}>
          <View style={s.badge}>
            <Icon ios="info.circle.fill" material="info" size={18} color={color.accent} />
          </View>
          <Text style={s.title} accessibilityRole="header">
            {title}
          </Text>
          <Tap onPress={onClose} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
            <Icon ios="xmark" material="close" size={15} color={color.ink} />
          </Tap>
        </View>
        <Text style={s.body}>{body}</Text>
        {learn && (
          <Tap
            onPress={() => {
              onClose();
              openLearn(learn);
            }}
            style={s.learn}
            accessibilityRole="link"
          >
            <Text style={s.learnText}>Read the full guide</Text>
            <Icon ios="arrow.right" material="arrow_forward" size={14} color={color.accentSoft} />
          </Tap>
        )}
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  i: { ...font.monoBold, fontSize: 12, lineHeight: 14 },
  backdrop: { backgroundColor: "rgba(4,10,20,0.66)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", maxWidth: 620, alignSelf: "center", paddingHorizontal: 22, paddingTop: 10, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: color.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  grabber: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: color.lineStrong, marginBottom: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: alpha(color.accent, 0.14) },
  title: { ...type.heading, flex: 1 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
  body: { ...type.body, color: color.ink, marginTop: 14 },
  learn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44, marginTop: 8, borderRadius: radius.control },
  learnText: { ...font.bodySemi, fontSize: 15, color: color.accentSoft },
});
