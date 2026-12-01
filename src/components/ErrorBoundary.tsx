import { Component, ReactNode } from "react";
import { RotateCcw } from "lucide-react";

interface Props { children: ReactNode }
interface State { hasError: boolean; error?: Error }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error("ErrorBoundary caught:", error, info);
  }

  reset = () => this.setState({ hasError: false, error: undefined });

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center text-center px-4">
          <p className="text-xs font-bold tracking-[0.06em] uppercase text-primary">Something went wrong</p>
          <h2 className="font-serif font-medium text-[40px] leading-[1.05] tracking-[-0.03em] mt-3 mb-3">This page hit a snag.</h2>
          <p className="text-muted-foreground max-w-[420px] break-words">{this.state.error?.message ?? "An unexpected error occurred."}</p>
          <div className="flex gap-2.5 mt-6">
            <button onClick={this.reset} className="inline-flex items-center gap-2 h-11 px-6 rounded-full bg-foreground text-background text-sm font-semibold hover:opacity-90">
              <RotateCcw className="w-4 h-4" /> Try again
            </button>
            <a href="/" className="inline-flex items-center h-11 px-6 rounded-full border-[1.5px] border-foreground text-sm font-semibold hover:bg-foreground hover:text-background transition-colors">
              Go to home
            </a>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
