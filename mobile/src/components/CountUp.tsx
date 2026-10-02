import { useEffect, useRef, useState } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { useReduceMotion } from "../lib/motion";

/** A number that counts to its value (cubic ease-out); tabular figures keep the width steady. */
export function CountUp({ value, duration = 700, style }: { value: number; duration?: number; style?: StyleProp<TextStyle> }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) {
      from.current = value;
      return;
    }
    const start = Date.now();
    const begin = from.current;
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const v = Math.round(begin + (value - begin) * (1 - Math.pow(1 - t, 3)));
      setShown(v);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduce]);
  return <Text style={[style, { fontVariant: ["tabular-nums"] }]}>{reduce ? value : shown}</Text>;
}
