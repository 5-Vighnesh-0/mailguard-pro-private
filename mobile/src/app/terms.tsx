import { LegalDoc } from "../components/LegalDoc";
import { TERMS } from "../lib/legal";

export default function Terms() {
  return <LegalDoc title="Terms of Use" sections={TERMS} />;
}
