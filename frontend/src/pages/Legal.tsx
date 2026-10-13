import { Link, useLocation } from "react-router-dom";
import { EFFECTIVE, PRIVACY, SECURITY, TERMS } from "../data/legal";
import { usePageTitle } from "../lib/usePageTitle";

// Set VITE_CONTACT_EMAIL at build time; the same address as the app's EXPO_PUBLIC_CONTACT_EMAIL
const CONTACT = import.meta.env.VITE_CONTACT_EMAIL ?? "";

export default function Legal() {
  const path = useLocation().pathname;
  const doc = path.startsWith("/terms") ? "terms" : path.startsWith("/security") ? "security" : "privacy";
  const title = { privacy: "Privacy Policy", terms: "Terms of Use", security: "Security & Disclosure" }[doc];
  usePageTitle(title);
  const sections = { privacy: PRIVACY, terms: TERMS, security: SECURITY }[doc];
  return (
    <article className="mx-auto max-w-2xl px-4 pt-12 sm:px-6">
      <p className="label-tech text-ink-dim">Effective {EFFECTIVE}</p>
      <h1 className="mt-3 font-display text-4xl font-bold tracking-[-0.02em] text-white sm:text-5xl">{title}</h1>
      {sections.map((s) => (
        <section key={s.heading} className="mt-10">
          <h2 className="font-display text-xl font-semibold text-white">{s.heading}</h2>
          {s.body.map((p) => (
            <p key={p.slice(0, 40)} className="mt-3 text-[15.5px] leading-relaxed text-ink-muted">
              {p}
            </p>
          ))}
        </section>
      ))}
      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold text-white">Contact</h2>
        <p className="mt-3 text-[15.5px] leading-relaxed text-ink-muted">
          Questions or requests:{" "}
          {CONTACT ? (
            <a className="text-violet-soft hover:text-white" href={`mailto:${CONTACT}`}>
              {CONTACT}
            </a>
          ) : (
            "—"
          )}
        </p>
      </section>
      <p className="mt-12 text-[13px] text-ink-dim">
        See also:{" "}
        {(["privacy", "terms", "security"] as const)
          .filter((d) => d !== doc)
          .map((d, i) => (
            <span key={d}>
              {i > 0 && " · "}
              <Link className="text-violet-soft hover:text-white" to={`/${d}`}>
                {{ privacy: "Privacy Policy", terms: "Terms of Use", security: "Security & Disclosure" }[d]}
              </Link>
            </span>
          ))}
      </p>
    </article>
  );
}
