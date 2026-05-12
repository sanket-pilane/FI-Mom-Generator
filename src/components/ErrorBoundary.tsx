import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    try {
      console.error('[ErrorBoundary] Caught render error:', error, info.componentStack)
    } catch {
      // logging itself must never throw
    }
  }

  private handleReload = () => {
    try {
      window.location.reload()
    } catch {
      this.setState({ hasError: false, error: null })
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children
    if (this.props.fallback) return this.props.fallback

    const message = this.state.error?.message ?? 'Unknown error'

    return (
      <div className="flex h-screen w-full items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-lg border border-destructive/40 bg-card p-6 shadow-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-semibold text-foreground">Something went wrong</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                The app hit an unexpected error. Your data is safe — reloading will recover the UI.
              </p>
              <pre className="mt-3 max-h-32 overflow-auto rounded bg-muted p-2 text-xs text-foreground/80">
                {message}
              </pre>
              <button
                onClick={this.handleReload}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Reload App
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
