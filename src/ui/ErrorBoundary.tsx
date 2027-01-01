import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button.js";
import { ErrorMessage } from "./ErrorMessage.js";
import { DEFAULT_ERROR_BOUNDARY_LABELS, type ErrorBoundaryLabels } from "./error-boundary-labels.js";
import styles from "./ErrorNotice.module.css";

/** What is known of a failure besides the error, for the host to report it. */
export interface ErrorReport {
  readonly componentStack?: string;
  /** The server's trace id, when the error is an `ApiError` that carries one. */
  readonly traceId?: string;
}

/** What a `fallback` of the host is given. */
export interface BoundaryFailure {
  readonly error: unknown;
  /** Shows the children again. */
  retry(): void;
}

export interface ErrorBoundaryProps {
  readonly children?: ReactNode;
  /** Changing it, as with the route, shows the children again after a failure. */
  readonly resetKey?: string | number;
  /** Takes the place of the default fallback. */
  readonly fallback?: (failure: BoundaryFailure) => ReactNode;
  readonly labels?: Partial<ErrorBoundaryLabels> | undefined;
  /** Called once for each failure, for the host to send it where it keeps them. */
  onError?(error: unknown, report: ErrorReport): void;
}

interface State {
  /** Wrapped, because anything can be thrown, `undefined` included. */
  readonly failure: { readonly error: unknown } | null;
}

/**
 * Keeps a failure to draw from taking the whole screen down: says so in its place and offers to try again. The
 * default fallback shows nothing of the error but its trace id, as a message or a stack may hold what nobody
 * should read. As any error boundary, it does not see failures of event handlers or of work done later.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  override state: State = { failure: null };

  static getDerivedStateFromError(error: unknown): State {
    return { failure: { error } };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    try {
      this.props.onError?.(error, {
        componentStack: info.componentStack ?? undefined,
        traceId: ErrorBoundary.traceIdOf(error),
      });
    } catch (failure) {
      globalThis.reportError(failure);
    }
  }

  override componentDidUpdate(previous: ErrorBoundaryProps, before: State): void {
    // Only a failure that was already shown: one that came with the new key would be retried without end.
    if (before.failure && previous.resetKey !== this.props.resetKey) this.retry();
  }

  override render(): ReactNode {
    const { failure } = this.state;
    if (!failure) return this.props.children;
    const { fallback } = this.props;
    return fallback ? fallback({ error: failure.error, retry: this.retry }) : this.notice(failure.error);
  }

  /** By its shape: `ui` takes only types from `core`, and a second copy of the library has its own `ApiError`. */
  private static traceIdOf(error: unknown): string | undefined {
    if (!(error instanceof Error) || !("status" in error) || !("traceId" in error)) return undefined;
    return typeof error.status === "number" && typeof error.traceId === "string" ? error.traceId : undefined;
  }

  private readonly retry = (): void => this.setState({ failure: null });

  private notice(error: unknown): ReactNode {
    const labels = { ...DEFAULT_ERROR_BOUNDARY_LABELS, ...this.props.labels };
    const traceId = ErrorBoundary.traceIdOf(error);
    return (
      <ErrorMessage role="alert">
        <p className={styles.title}>{labels.title}</p>
        <p className={styles.message}>{labels.message}</p>
        {traceId ? (
          <p className={styles.meta}>
            <span>
              {labels.reference}: <code translate="no">{traceId}</code>
            </span>
          </p>
        ) : null}
        <Button onClick={this.retry}>{labels.retry}</Button>
      </ErrorMessage>
    );
  }
}
