import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import type { ColorValue } from "react-native";

/** SF Symbol on iOS, Material Symbol on Android and web. */
export function Icon({ ios, material, size = 20, color }: { ios: SFSymbol; material: AndroidSymbol; size?: number; color: ColorValue }) {
  return <SymbolView name={{ ios, android: material, web: material }} size={size} tintColor={color} />;
}
