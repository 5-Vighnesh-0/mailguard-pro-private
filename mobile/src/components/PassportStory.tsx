import { useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useReduceMotion } from "../lib/motion";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dmarcPolicy, EXAMPLES, gates, ROLLOUT, type Example, type Sender } from "../lib/story";
import { color, font, gradient, radius, type } from "../lib/theme";
import { GradeChip } from "./GradeChip";
import { Icon } from "./Icon";
import { Eyebrow, PHOTO, PhotoPlane, RiseTitle, type Photo } from "./PhotoHeader";
import { Tap } from "./ui";

const PAPER = "linear-gradient(160deg, #f6f2e8 0%, #ece6d6 100%)";
const COVER = "radial-gradient(120% 80% at 30% 10%, #34401a 0%, #151a0b 45%, #070806 100%)";
const INK = "#1f1b2e";
const INK_SOFT = "#4c4660";
const PASS_INK = "#1d7a35";
const FAIL_INK = "#b42318";
const ROTATE_KEY = "mailguard.story.example";

/** Each time the app opens, the passport belongs to the next recorded domain. */
function useRotatingExample(): Example {
  const [ex, setEx] = useState(EXAMPLES[0]);
  useEffect(() => {
    AsyncStorage.getItem(ROTATE_KEY)
      .then((v) => {
        const i = (Number(v ?? -1) + 1) % EXAMPLES.length;
        setEx(EXAMPLES[i]);
        return AsyncStorage.setItem(ROTATE_KEY, String(i));
      })
      .catch(() => {});
  }, []);
  return ex;
}
const LAYERS = [
  { name: "SPF", pts: 30, tint: "#e3ff80" },
  { name: "DKIM", pts: 25, tint: "#7dd3fc" },
  { name: "DMARC", pts: 30, tint: "#d4ff3f" },
  { name: "MX", pts: 15, tint: "#4ade80" },
];

const CHAPTERS: { name: string; photo: Photo; focus: number }[] = [
  { name: "The question", photo: PHOTO.passportClosed, focus: 0.3 },
  { name: "The answer", photo: PHOTO.networkFiber, focus: 0.4 },
  { name: "The checks", photo: PHOTO.gatesCorridor, focus: 0.5 },
  { name: "The score", photo: PHOTO.passportStamped, focus: 0.62 },
  { name: "The fix", photo: PHOTO.rolloutSteps, focus: 0.75 },
];
const N = CHAPTERS.length;

/**
 * The website's Home story, told natively and vertically: one domain passport, pinned on
 * screen while you scroll through five chapters. The scroll position past the story's top
 * is the timeline: it opens the cover (a 3D hinge), drops the records into their visa
 * slots, lands the checkpoint stamps, and brings up the score and rollout plates, all
 * through the native driver. The chapter text cross-fades in place under the passport.
 * Must be a direct child of the screen's scroll content (it measures its own offset).
 */
export function PassportStory({ scrollY, onSkip, scrollTo }: { scrollY: Animated.Value; onSkip: () => void; scrollTo: (y: number) => void }) {
  const { width, height: screenH } = useWindowDimensions();
  const reduce = useReduceMotion();
  const ex = useRotatingExample();
  const D = ex.domain;
  const MRZ = `P<MG<<${D.toUpperCase().replace(/\./g, "<")}`.padEnd(30, "<");
  const RECORDS = [
    { label: "SPF · TXT", value: ex.spf },
    { label: "DKIM · KEYS", value: ex.dkim },
    { label: "DMARC · TXT", value: ex.dmarc },
    { label: "MX", value: ex.mx },
  ];
  const SW = Math.min(width, 664);
  // the pinned stage has to fit the visible scroll area (screen minus status and tab bars)
  const view = screenH - 150;
  const P = Math.max(110, Math.min(176, Math.floor((SW - 36) / 2), Math.floor((view - 270) / 2 / 1.36)));
  const H = Math.round(P * 1.36);
  const STEP = Math.round(screenH * 0.6); // scroll distance per chapter

  const [top, setTop] = useState<number | null>(null);
  const [stageH, setStageH] = useState(0);
  const [panelH, setPanelH] = useState<number[]>([]);
  const [active, setActive] = useState(0);
  const [sender, setSender] = useState<Sender>("forger");
  const g = gates(ex, sender);
  const t0 = top ?? 1e6;
  const travel = (N - 1) * STEP;

  // scroll → story position, in the units the chapter maths below was written in (SW per chapter)
  const x = scrollY.interpolate({ inputRange: [t0, t0 + travel], outputRange: [0, (N - 1) * SW], extrapolate: "clamp" });
  const pin = scrollY.interpolate({ inputRange: [t0, t0 + travel], outputRange: [0, travel], extrapolate: "clamp" });
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      const k = Math.max(0, Math.min(N - 1, Math.round((value - t0) / STEP)));
      setActive((a) => (a === k ? a : k));
    });
    return () => scrollY.removeListener(id);
  }, [scrollY, t0, STEP]);
  const goTo = (k: number) => scrollTo(t0 + k * STEP);

  /** Chapter-relative ramp: 0 before c0, 1 after c1 (in chapters). */
  const ramp = (c0: number, c1: number) => x.interpolate({ inputRange: [c0 * SW, c1 * SW], outputRange: [0, 1], extrapolate: "clamp" });
  /** Visible around chapter k, fading through the neighbours (first and last hold at the ends). */
  const win = (k: number) =>
    x.interpolate({
      inputRange: [(k - 0.55) * SW, k * SW, (k + 0.55) * SW],
      outputRange: [k === 0 ? 1 : 0, 1, k === N - 1 ? 1 : 0],
      extrapolate: "clamp",
    });
  // the cover swings open over the first half chapter of scrolling
  const open = ramp(0.08, 0.6);

  const shift = open.interpolate({ inputRange: [0, 1], outputRange: [-P / 2, 0] });
  const coverO = open.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [1, 1, 0, 0] });
  const backO = open.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [0, 0, 1, 1] });
  const coverR = open.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-180deg"] });
  const backR = open.interpolate({ inputRange: [0, 1], outputRange: ["180deg", "0deg"] });
  const plateO = ramp(2.4, 2.8);

  const slotH = (H - 54) / 4;
  const slotTop = (i: number) => 30 + i * slotH;
  const stampAt: [number, number, string][] = [
    [0.5, 0.27, "-12deg"],
    [0.42, 0.52, "7deg"],
    [0.56, 0.77, "-5deg"],
  ];
  const stamps = [
    { name: "SPF", pass: g.spf === "pass", detail: g.spf },
    { name: "DKIM", pass: g.dkim === "pass", detail: g.dkim === "pass" ? "signed" : "no signature" },
    { name: "DMARC", pass: g.dmarc, detail: g.dmarc ? "aligned DKIM" : "no aligned pass" },
  ];
  const outcome =
    sender === "forwarded"
      ? { word: "Delivered.", tone: color.pass, why: "DMARC passes on the aligned DKIM signature alone, so SPF failing at the forwarder doesn't matter." }
      : g.outcome === "rejected"
        ? { word: "Rejected.", tone: color.pass, why: "DMARC fails and p=reject asks receivers to refuse it." }
        : g.outcome === "spam"
          ? { word: "Spam folder.", tone: color.warn, why: "DMARC fails and p=quarantine asks receivers to file it as spam." }
          : { word: "Delivered.", tone: color.fail, why: "Nothing tells receivers to stop it." };

  const page = (k: number, children: ReactNode, label?: string) => (
    <Animated.View
      key={k}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        setPanelH((a) => (a[k] === h ? a : Object.assign([...a], { [k]: h })));
      }}
      pointerEvents={active === k ? "auto" : "none"}
      style={[s.chapter, { opacity: win(k), transform: reduce ? [] : [{ translateY: x.interpolate({ inputRange: [(k - 1) * SW, k * SW, (k + 1) * SW], outputRange: [40, 0, -40], extrapolate: "clamp" }) }] }]}
      accessibilityElementsHidden={active !== k}
      importantForAccessibility={active === k ? "auto" : "no-hide-descendants"}
    >
      <View style={s.panel} accessible={!!label} accessibilityLabel={label}>
        <Eyebrow>{CHAPTERS[k].name}</Eyebrow>
        {children}
      </View>
    </Animated.View>
  );

  return (
    <View style={{ marginHorizontal: -22, height: (stageH || view) + travel }} onLayout={(e) => setTop(e.nativeEvent.layout.y)}>
    <Animated.View style={{ overflow: "hidden", transform: [{ translateY: pin }] }} onLayout={(e) => setStageH(e.nativeEvent.layout.height)}>
      {/* ---------- one photograph per chapter, crossing through each swipe ---------- */}
      {stageH > 0 &&
        CHAPTERS.map((c, k) => (
          <Animated.View
            key={c.name}
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: win(k),
                transform: reduce ? [] : [{ translateX: x.interpolate({ inputRange: [(k - 1) * SW, k * SW, (k + 1) * SW], outputRange: [60, 0, -60], extrapolate: "clamp" }) }],
              },
            ]}
          >
            <PhotoPlane photo={c.photo} width={SW} height={stageH} focus={c.focus} opacity={0.6} />
          </Animated.View>
        ))}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, gradient("linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.1) 18%, rgba(0,0,0,0.1) 42%, rgba(0,0,0,0.88) 66%, #050505 100%)")]} />

      <View style={s.topRow}>
        <Eyebrow>Reads public DNS only</Eyebrow>
        <Tap onPress={onSkip} style={s.skip} accessibilityRole="button" accessibilityLabel="Leave the story and check your own domain">
          <Text style={s.skipText}>Check yours</Text>
          <Icon ios="arrow.up" material="arrow_upward" size={13} color={color.accentSoft} />
        </Tap>
      </View>

      {/* ---------- the domain passport, carried through every chapter ---------- */}
      <View style={{ height: H + 14, alignItems: "center", marginTop: 6 }}>
        <Animated.View
          style={{ width: 2 * P, height: H, transform: [{ translateX: shift }] }}
          accessibilityElementsHidden={active > 0}
          importantForAccessibility={active > 0 ? "no-hide-descendants" : "auto"}
        >
          {/* page edges peek out under the visa page */}
          <View style={[s.edge, { left: P, width: P, height: H, backgroundColor: "#d9d2bf", transform: [{ translateX: 4 }, { translateY: 4 }] }]} />
          <View style={[s.edge, { left: P, width: P, height: H, backgroundColor: "#e4dece", transform: [{ translateX: 2 }, { translateY: 2 }] }]} />

          {/* visa page: four slots the DNS answers drop into */}
          <View style={[s.page, { left: P, width: P, height: H, borderTopRightRadius: 12, borderBottomRightRadius: 12 }, gradient(PAPER)]}>
            <View style={[s.spineShade, { left: 0 }, gradient("linear-gradient(90deg, rgba(31,27,46,0.18), rgba(31,27,46,0))")]} />
            <Text style={[s.micro, { position: "absolute", left: 10, top: 11, fontFamily: font.monoBold.fontFamily }]}>VISAS · PAGE 2</Text>
            {RECORDS.map((r, i) => (
              <View key={r.label} style={[s.slot, { top: slotTop(i), height: slotH - 5 }]}>
                <Text style={[s.micro, { fontFamily: font.monoBold.fontFamily }]}>{r.label.split(" ")[0]}</Text>
                <Text style={[s.micro, { opacity: 0.7 }]}>awaiting DNS</Text>
              </View>
            ))}
            {RECORDS.map((r, i) => {
              const p = ramp(0.35 + i * 0.12, 0.75 + i * 0.06);
              return (
                <Animated.View
                  key={r.label}
                  style={[s.visa, { top: slotTop(i), height: slotH - 5, opacity: p, transform: reduce ? [] : [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-36, 0] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}
                >
                  <View style={s.visaHead}>
                    <Text style={s.visaLabel}>{r.label}</Text>
                    <Icon ios="checkmark.shield.fill" material="verified_user" size={10} color="#5f7a00" />
                  </View>
                  <Text style={s.visaValue} numberOfLines={2}>
                    {r.value}
                  </Text>
                </Animated.View>
              );
            })}
            {stamps.map((st, j) => {
              const land = ramp(1.4 + j * 0.15, 1.62 + j * 0.15);
              const ink = st.pass ? PASS_INK : FAIL_INK;
              return (
                <Animated.View
                  key={st.name}
                  style={[s.stampWrap, { left: stampAt[j][0] * P - 52, top: stampAt[j][1] * H - 28, opacity: land, transform: [{ scale: reduce ? 1 : land.interpolate({ inputRange: [0, 1], outputRange: [1.6, 1] }) }, { rotate: stampAt[j][2] }] }]}
                >
                  <View style={[s.stamp, { borderColor: ink }]}>
                    <Text style={[s.stampName, { color: ink }]}>{st.name}</Text>
                    <Text style={[s.stampWord, { color: ink }]}>{st.pass ? "PASS" : "FAIL"}</Text>
                    <Text style={[s.stampDetail, { color: ink }]}>{st.detail}</Text>
                  </View>
                </Animated.View>
              );
            })}
            <Text style={[s.micro, { position: "absolute", left: 10, bottom: 7, opacity: 0.6, letterSpacing: 1 }]} numberOfLines={1}>
              {MRZ}
            </Text>

            {/* the dark plate that takes over the page for the score and the ladder */}
            <Animated.View style={[s.plate, { opacity: plateO }, gradient("radial-gradient(120% 90% at 50% 0%, #1c2410 0%, #0b0c09 70%)")]}>
              <Animated.View style={[StyleSheet.absoluteFill, s.plateInner, { opacity: win(3) }]}>
                <Text style={s.plateLabel}>SCORE · {ex.recordedOn.toUpperCase()}</Text>
                <View style={s.scoreRow}>
                  <Text style={s.scoreBig}>{ex.score}</Text>
                  <Text style={s.scoreOf}>/100</Text>
                  <View style={{ marginLeft: "auto" }}>
                    <GradeChip grade={ex.grade} size={30} />
                  </View>
                </View>
                {LAYERS.map((l) => (
                  <View key={l.name} style={{ marginTop: 7 }}>
                    <View style={s.barHead}>
                      <Text style={s.barName}>{l.name}</Text>
                      <Text style={s.barName}>{l.pts} pts</Text>
                    </View>
                    <View style={s.barTrack}>
                      <View style={{ width: `${(l.pts / 30) * 100}%`, height: "100%", borderRadius: 3, backgroundColor: l.tint }} />
                    </View>
                  </View>
                ))}
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, s.plateInner, { opacity: win(4) }]}>
                <Text style={s.plateLabel}>DMARC ROLLOUT</Text>
                {ROLLOUT.map((r, i) => {
                  const here = r.policy === dmarcPolicy(ex.dmarc);
                  return (
                    <View key={r.policy}>
                      {i > 0 && (
                        <View style={s.gateRow}>
                          <Icon ios="lock.fill" material="lock" size={9} color={color.inkDim} />
                          <Text style={s.gateText}>waits for rua reports</Text>
                        </View>
                      )}
                      <View style={[s.rung, here && { borderColor: color.accentSoft, backgroundColor: "rgba(212,255,63,0.16)" }]}>
                        <Text style={s.rungVerb}>{r.verb}</Text>
                        <Text style={s.rungPolicy}>p={r.policy}</Text>
                        {here && <Text style={s.here}>{D}</Text>}
                      </View>
                    </View>
                  );
                })}
              </Animated.View>
            </Animated.View>
          </View>

          {/* identity page: the cover's back, swung over to the left */}
          <Animated.View style={[s.page, { left: 0, width: P, height: H, borderTopLeftRadius: 12, borderBottomLeftRadius: 12, opacity: backO, transform: [{ perspective: 1200 }, { translateX: P / 2 }, { rotateY: backR }, { translateX: -P / 2 }] }, gradient(PAPER)]}>
            <View style={[s.spineShade, { right: 0 }, gradient("linear-gradient(270deg, rgba(31,27,46,0.18), rgba(31,27,46,0))")]} />
            <Text style={[s.micro, { position: "absolute", left: 10, top: 11, fontFamily: font.monoBold.fontFamily }]}>IDENTITY · PAGE 1</Text>
            <View style={s.photoBox}>
              <Icon ios="globe" material="public" size={24} color="#5f7a00" />
            </View>
            <View style={{ position: "absolute", left: 68, right: 8, top: 32, gap: 4 }}>
              <Text style={s.micro}>DOMAIN</Text>
              <Text style={s.idValue} numberOfLines={1}>
                {D}
              </Text>
              <Text style={s.micro}>ISSUER</Text>
              <Text style={[s.idValue, { fontSize: 9 }]}>Public DNS</Text>
            </View>
            <Text style={[s.micro, { position: "absolute", left: 10, top: H * 0.5 }]}>CLAIMS TO HAVE SENT</Text>
            <View style={[s.claim, { top: H * 0.5 + 14 }]}>
              <Text style={s.claimText} numberOfLines={1}>
                billing@{D}
              </Text>
            </View>
            <Text style={[s.micro, { position: "absolute", left: 10, bottom: 7, opacity: 0.6, letterSpacing: 1 }]} numberOfLines={1}>
              {MRZ}
            </Text>
          </Animated.View>

          {/* the cover, hinged at the spine */}
          <Animated.View style={[s.cover, { left: P, width: P, height: H, opacity: coverO, transform: [{ perspective: 1200 }, { translateX: -P / 2 }, { rotateY: coverR }, { translateX: P / 2 }] }, gradient(COVER)]}>
            <View style={[s.spineShade, { left: 0, width: 10 }, gradient("linear-gradient(90deg, rgba(0,0,0,0.35), rgba(0,0,0,0))")]} />
            <Text style={s.coverKicker}>DOMAIN PASSPORT</Text>
            <View style={s.crest}>
              <Icon ios="checkmark.shield" material="verified_user" size={26} color={color.accentSoft} />
            </View>
            <Text style={s.coverDomain}>{D}</Text>
            <Text style={s.coverSub}>ISSUED FROM PUBLIC DNS</Text>
          </Animated.View>

          {active === 0 && (
            <Pressable
              onPress={() => goTo(1)}
              style={({ pressed }) => [{ position: "absolute", left: P, top: 0, width: P, height: H }, pressed && { transform: [{ scale: 0.985 }] }]}
              accessibilityRole="button"
              accessibilityLabel={`Open the domain passport of ${D}`}
            />
          )}
        </Animated.View>
      </View>
      <Animated.Text style={[s.hint, { opacity: win(0) }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        Keep scrolling to open the passport
      </Animated.Text>

      {/* ---------- the chapters, stacked in place: scrolling cross-fades them ---------- */}
      <View style={{ marginTop: 6, marginHorizontal: 22, height: Math.max(150, ...panelH.filter(Boolean)) }}>
        {page(
          0,
          <>
            <View style={{ marginTop: 10 }}>
              <RiseTitle text={`A message from billing@${D} just arrived. Can it prove who sent it?`} accent={`billing@${D}`} style={[s.h2, { marginTop: 0 }]} />
            </View>
            <Text style={s.body}>Every domain carries a passport in public DNS. Open it and follow the checks a receiving server runs.</Text>
          </>,
        )}
        {page(
          1,
          <>
            <Text style={s.h2} accessibilityRole="header">
              The receiving server asks DNS. Four records come back as visa pages.
            </Text>
            <Text style={s.body}>
              SPF, DKIM, DMARC and MX for {D}, as MailGuard recorded them on {ex.recordedOn}.
            </Text>
          </>,
          `Chapter 2, The answer. The receiving server asks DNS. Four records come back as visa pages. ${RECORDS.map((r) => `${r.label}: ${r.value}`).join(". ")}`,
        )}
        {page(
          2,
          <>
            <Text style={s.h2} accessibilityRole="header">
              Three checkpoints stamp it.
            </Text>
            <View style={s.segment} accessibilityRole="radiogroup">
              {(["forger", "forwarded"] as const).map((k) => (
                <Tap key={k} onPress={() => setSender(k)} style={[s.seg, sender === k && s.segOn]} accessibilityRole="radio" accessibilityState={{ selected: sender === k }} accessibilityLabel={k === "forger" ? "Sent by a forger" : "Genuine message, forwarded"}>
                  <Text style={[s.segText, sender === k && { color: color.ink }]}>{k === "forger" ? "Forger" : "Genuine, forwarded"}</Text>
                </Tap>
              ))}
            </View>
            <Text style={s.body} accessibilityLiveRegion="polite">
              SPF {g.spf}, DKIM {g.dkim === "pass" ? "pass" : "none"}, DMARC {g.dmarc ? "pass" : "fail"}. <Text style={{ color: outcome.tone, ...font.bodySemi }}>{outcome.word}</Text> {outcome.why}
            </Text>
            <Text style={[s.body, { color: color.inkDim, fontSize: 12.5 }]}>DMARC passes when SPF or DKIM passes aligned with the From domain.</Text>
          </>,
        )}
        {page(
          3,
          <>
            <Text style={s.h2} accessibilityRole="header">
              The stamps add up to {ex.score}/100, grade {ex.grade}.
            </Text>
            <Text style={s.body}>Points per layer: SPF 30, DKIM 25, DMARC 30, MX 15. Critical flaws cap the grade whatever the points say, and a failed lookup shows “?”, never a confident letter.</Text>
          </>,
        )}
        {page(
          4,
          <>
            <Text style={s.h2} accessibilityRole="header">
              Fixes in order, and a rollout that waits for evidence.
            </Text>
            <Text style={s.body}>DNS can’t show who sends mail for you, so each tightening step unlocks only when your aggregate (rua) reports show legitimate senders passing aligned SPF or DKIM.</Text>
          </>,
        )}
      </View>

      <View style={s.dots}>
        {CHAPTERS.map((c, k) => (
          <Pressable key={c.name} onPress={() => goTo(k)} style={s.dotHit} accessibilityRole="button" accessibilityLabel={`Chapter ${k + 1}: ${c.name}`} accessibilityState={{ selected: active === k }}>
            <Animated.View style={[s.dot, { opacity: win(k).interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ scaleX: win(k).interpolate({ inputRange: [0, 1], outputRange: [1, 3] }) }] }]} />
          </Pressable>
        ))}
      </View>
    </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  chapter: { position: "absolute", left: 0, right: 0, top: 0 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingTop: 14 },
  skip: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.45)" },
  skipText: { ...font.bodySemi, fontSize: 13, color: color.accentSoft },
  edge: { position: "absolute", top: 0, borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  page: { position: "absolute", top: 0, overflow: "hidden", backgroundColor: "#f3eee2" },
  spineShade: { position: "absolute", top: 0, bottom: 0, width: 18 },
  micro: { fontFamily: font.mono.fontFamily, fontSize: 7.5, letterSpacing: 0.8, color: INK_SOFT },
  slot: { position: "absolute", left: 10, right: 10, justifyContent: "space-between", paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(76,70,96,0.35)" },
  visa: { position: "absolute", left: 10, right: 10, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5, backgroundColor: "#fbf8f1", borderWidth: 1, borderColor: "rgba(15,118,110,0.45)", shadowColor: INK, shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  visaHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  visaLabel: { fontFamily: font.monoBold.fontFamily, fontSize: 8, letterSpacing: 0.8, color: "#5f7a00" },
  visaValue: { fontFamily: font.mono.fontFamily, fontSize: 8, lineHeight: 10, color: INK, marginTop: 1 },
  stampWrap: { position: "absolute", width: 104, alignItems: "center" },
  stamp: { alignItems: "center", paddingHorizontal: 9, paddingVertical: 3, borderWidth: 2.5, borderRadius: 7, backgroundColor: "rgba(251,248,241,0.88)" },
  stampName: { fontFamily: font.monoBold.fontFamily, fontSize: 8, letterSpacing: 1.4 },
  stampWord: { ...font.display, fontSize: 18, lineHeight: 20, fontWeight: "800", letterSpacing: 1 },
  stampDetail: { fontFamily: font.monoBold.fontFamily, fontSize: 7.5 },
  plate: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderTopRightRadius: 12, borderBottomRightRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#0b0c09" },
  plateInner: { padding: 12 },
  plateLabel: { fontFamily: font.monoBold.fontFamily, fontSize: 7.5, letterSpacing: 1, color: color.inkMuted },
  scoreRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 6 },
  scoreBig: { ...font.display, fontSize: 40, lineHeight: 42, color: color.ink, letterSpacing: -1, fontVariant: ["tabular-nums"] },
  scoreOf: { ...font.bodyMedium, fontSize: 13, color: color.inkMuted, marginBottom: 6, marginLeft: 2 },
  barHead: { flexDirection: "row", justifyContent: "space-between" },
  barName: { fontFamily: font.mono.fontFamily, fontSize: 8.5, color: color.inkMuted },
  barTrack: { height: 5, marginTop: 3, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.08)" },
  gateRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 8, paddingVertical: 4 },
  gateText: { fontFamily: font.mono.fontFamily, fontSize: 8, color: color.inkMuted },
  rung: { marginTop: 4, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: "rgba(255,255,255,0.03)" },
  rungVerb: { ...font.bodySemi, fontSize: 13, color: color.ink },
  rungPolicy: { fontFamily: font.mono.fontFamily, fontSize: 9, color: color.inkMuted, marginTop: 1 },
  here: { position: "absolute", right: 8, top: 8, fontFamily: font.monoBold.fontFamily, fontSize: 8, color: color.accentSoft },
  photoBox: { position: "absolute", left: 10, top: 32, width: 50, height: 62, borderRadius: 5, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,118,110,0.10)", borderWidth: 1, borderColor: "rgba(76,70,96,0.25)" },
  idValue: { fontFamily: font.monoBold.fontFamily, fontSize: 10.5, color: INK, marginTop: -3 },
  claim: { position: "absolute", left: 10, right: 10, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: "rgba(180,35,24,0.45)", backgroundColor: "rgba(180,35,24,0.06)" },
  claimText: { fontFamily: font.monoBold.fontFamily, fontSize: 10, color: INK },
  cover: { position: "absolute", top: 0, overflow: "hidden", alignItems: "center", borderTopRightRadius: 12, borderBottomRightRadius: 12, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, backgroundColor: "#20240f", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(227,255,128,0.35)", shadowColor: "#050c18", shadowOpacity: 0.7, shadowRadius: 22, shadowOffset: { width: 0, height: 16 }, elevation: 10 },
  coverKicker: { fontFamily: font.monoBold.fontFamily, fontSize: 8.5, letterSpacing: 2.6, color: color.accentSoft, marginTop: 22 },
  crest: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center", marginTop: 26, borderWidth: 1, borderColor: "rgba(227,255,128,0.45)", backgroundColor: "rgba(227,255,128,0.1)" },
  coverDomain: { ...font.display, fontSize: 20, color: color.ink, letterSpacing: -0.4, marginTop: 18 },
  coverSub: { fontFamily: font.mono.fontFamily, fontSize: 7.5, letterSpacing: 1.6, color: color.accentSoft, marginTop: 8 },
  hint: { ...type.caption, color: color.inkMuted, textAlign: "center", marginTop: 2 },
  panel: { padding: 16, borderRadius: radius.card, backgroundColor: "rgba(5,5,5,0.84)", borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
  h2: { ...font.display, fontSize: 21, lineHeight: 26, letterSpacing: -0.4, color: color.ink, marginTop: 10 },
  body: { ...type.small, color: color.inkMuted, marginTop: 8 },
  segment: { flexDirection: "row", gap: 6, marginTop: 12 },
  seg: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong, backgroundColor: "rgba(255,255,255,0.04)" },
  segOn: { borderColor: "rgba(227,255,128,0.6)", backgroundColor: "rgba(212,255,63,0.22)" },
  segText: { ...font.bodySemi, fontSize: 13, color: color.inkMuted },
  dots: { flexDirection: "row", justifyContent: "center", marginTop: 4 },
  dotHit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.accentSoft },
});

