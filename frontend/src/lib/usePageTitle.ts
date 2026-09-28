import { useEffect } from "react";

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · MailGuard Pro` : "MailGuard Pro — Email Authentication Analyzer";
  }, [title]);
}
