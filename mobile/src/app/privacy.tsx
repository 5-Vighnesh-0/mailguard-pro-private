import { LegalDoc } from "../components/LegalDoc";
import { PRIVACY } from "../lib/legal";

export default function Privacy() {
  return <LegalDoc title="Privacy Policy" sections={PRIVACY} />;
}
