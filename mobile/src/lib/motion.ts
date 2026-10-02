import { useEffect, useState } from "react";
import { AccessibilityInfo, Easing } from "react-native";

// One motion language for the app: confident deceleration, short routine moves.
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const DURATION = { feedback: 140, state: 240, enter: 420 } as const;
/** Gap between siblings when a list appears; the cap keeps the last item under ~0.3 s. */
export const STAGGER = { step: 40, maxItems: 7 } as const;

/** Live Reduce Motion setting (updates if the user flips it while the app is open). */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}
