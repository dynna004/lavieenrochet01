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
}

interface SceneErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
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
      return (
        <div
          role="alert"
          className="flex h-[420px] flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-6 text-center lg:h-[520px]"
        >
          <p className="text-xs font-semibold text-red-900">3D Preview Error</p>
          <p className="mt-1 text-xs text-red-800">{this.state.errorMessage}</p>
          <p className="mt-2 text-[11px] text-red-700">
            Your pattern editor and saved project remain safe and usable.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: "" })}
            className="mt-3 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Retry 3D Preview
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
