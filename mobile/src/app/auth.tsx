import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";

// Where provider sign-in returns. The auth session reads the URL itself; on the
// web this closes the popup, and a stray deep link just lands on Scan.
WebBrowser.maybeCompleteAuthSession();

export default function AuthReturn() {
  return <Redirect href="/" />;
}
