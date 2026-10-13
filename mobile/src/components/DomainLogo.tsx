import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { API_URL } from "../lib/api";
import { font } from "../lib/theme";

// Letter tiles for sites without an icon: the hue is stable per domain
const HUES = ["#d4ff3f", "#e3ff80", "#7dd3fc", "#4ade80", "#fb923c", "#60a5fa", "#fbbf24"];
const hue = (domain: string) => HUES[[...domain].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];

/**
 * The domain's own icon (fetched and cached by our server, never a third-party
 * favicon service) on a light tile, so black marks like GitHub's stay visible.
 * The letter tile shows while it loads and stays when the site has no icon.
 */
export function DomainLogo({ domain, size = 40 }: { domain: string; size?: number }) {
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const radius = size * 0.28;
  const c = hue(domain);
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      {state !== "ok" && (
        <View style={[s.tile, { width: size, height: size, borderRadius: radius, backgroundColor: `${c}26`, borderColor: `${c}66` }]}>
          <Text style={[s.letter, { color: c, fontSize: size * 0.46 }]}>{domain[0]?.toUpperCase()}</Text>
        </View>
      )}
      {state !== "none" && (
        <View style={[s.tile, s.light, { width: size, height: size, borderRadius: radius, opacity: state === "ok" ? 1 : 0 }]}>
          <Image
            source={{ uri: `${API_URL}/api/logo/${encodeURIComponent(domain)}` }}
            style={{ width: size * 0.66, height: size * 0.66 }}
            resizeMode="contain"
            onLoad={() => setState("ok")}
            onError={() => setState("none")}
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tile: { position: "absolute", alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth },
  light: { backgroundColor: "#f5f6f8", borderColor: "rgba(255,255,255,0.6)" },
  letter: { ...font.display },
});
