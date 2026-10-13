import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportError } from "../lib/reportError";
import { ErrorPanel } from "./ui";

export default class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page crashed:", error, info.componentStack);
    reportError(error, info.componentStack ?? undefined);
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="px-4 py-20">
        <ErrorPanel
          title="Something went wrong"
          message="This page hit an unexpected error. Reloading usually fixes it."
          action={
            <button className="btn btn-primary h-10 px-4 text-[13px]" onClick={() => window.location.reload()}>
              Reload page
            </button>
          }
        />
      </div>
    );
  }
}
