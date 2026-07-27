import { Component, type ReactNode } from "react";

interface DocumentErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

interface DocumentErrorBoundaryState {
  failed: boolean;
}

export class DocumentErrorBoundary extends Component<
  DocumentErrorBoundaryProps,
  DocumentErrorBoundaryState
> {
  override state: DocumentErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): DocumentErrorBoundaryState {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
