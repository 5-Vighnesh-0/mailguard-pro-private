import { StyleSheet, Text, View } from "react-native";
import { font, gradeColor } from "../lib/theme";

export function GradeChip({ grade, size = 36 }: { grade: string; size?: number }) {
  const c = gradeColor(grade);
  return (
    <View style={[s.chip, { width: size, height: size, borderRadius: size * 0.32, borderColor: c, backgroundColor: `${c}14` }]}>
      <Text style={[s.text, { color: c, fontSize: size * 0.48 }]}>{grade}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  text: { ...font.display },
});
