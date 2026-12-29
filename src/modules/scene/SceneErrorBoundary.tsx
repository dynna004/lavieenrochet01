/**
 * Error Boundary khusus untuk area 3D Preview.
 * Sesuai docs/04-SYSTEM-ARCHITECTURE.md & docs/02-REQUIREMENTS.md (NFR-03):
 * kegagalan WebGL atau error generasi mesh TIDAK BOLEH merusak/menjatuhkan editor pola
 * maupun data proyek yang tersimpan.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

interface SceneErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  /** Konten pratinjau alternatif (mis. 2D SVG silhouette) jika WebGL gagal dibuat. */
  fallbackContent?: ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

function isWebGlContextError(message: string): boolean {
  return /webgl|context/i.test(message);
}

export class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  state: SceneErrorBoundaryState = {
    hasError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: Error): SceneErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || "Unexpected 3D rendering error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("3D preview error caught by SceneErrorBoundary:", error, info);
  }

  componentDidUpdate(prevProps: SceneErrorBoundaryProps) {
    // Jika pola atau proyek berubah, otomatis coba pulihkan preview
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: "" });
    }
  }

  render() {
    if (this.state.hasError) {
      const webglError = isWebGlContextError(this.state.errorMessage);
      return (
        <div
          role="alert"
          className="flex h-full min-h-[460px] flex-col items-center justify-between gap-3 rounded-xl border border-neutral-300 bg-neutral-50 p-4 pt-14 text-center dark:border-neutral-700 dark:bg-neutral-900"
        >
          <div className="max-w-md space-y-1">
            <p className="text-xs font-semibold text-red-900 dark:text-red-300">
              {webglError ? "3D Preview Error (WebGL2 Unavailable)" : "3D Preview Error"}
            </p>
            <p className="text-xs text-red-800 dark:text-red-400">{this.state.errorMessage}</p>
            {webglError && (
              <p className="text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-300">
                Browser GPU/WebGL2 sedang nonaktif atau perlu di-restart (buka{" "}
                <code className="rounded bg-neutral-200 px-1 py-0.5 font-mono text-[10px] dark:bg-neutral-800">
                  chrome://restart
                </code>{" "}
                / aktifkan Graphics Acceleration).
              </p>
            )}
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400">
              Your pattern editor and saved project remain safe and usable.
            </p>
          </div>

          {this.props.fallbackContent}

          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: "" })}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-100 dark:border-red-900/70 dark:bg-neutral-800 dark:text-red-300 dark:hover:bg-red-950/60"
          >
            Retry 3D Preview
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
