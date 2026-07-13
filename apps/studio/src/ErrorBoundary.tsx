import { Component, type ErrorInfo, type ReactNode } from 'react';
import { docStore } from './store/doc.js';
import { saveTwz } from './project/fileActions.js';
import { t } from './i18n/index.js';

/**
 * A crash must never be a blank screen.
 *
 * There is no server copy of anything in this app, so a white page after an
 * unhandled error means a student's work is sitting in memory, one refresh away
 * from being gone forever. So the boundary does two things that matter more than
 * looking tidy:
 *
 *   1. It offers to SAVE THE DOCUMENT immediately -- the document store is still
 *      intact even when React's tree is not, because the store lives outside it.
 *   2. It shows what actually broke, so a bug report is possible.
 *
 * Autosave should already have caught it, but "should" is doing a lot of work in
 * that sentence, and a save button costs nothing.
 */
interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  info: ErrorInfo | null;
  saved: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, info: null, saved: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ info });
    console.error('Unhandled error', error, info.componentStack);
  }

  private rescue = (): void => {
    try {
      saveTwz(docStore().getDoc());
      this.setState({ saved: true });
    } catch (err) {
      console.error('Could not save the document after a crash', err);
    }
  };

  override render(): ReactNode {
    const { error, info, saved } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="crash" role="alert">
        <div className="crash-box">
          <h1>{t('crash.title')}</h1>
          <p>{t('crash.body')}</p>

          <div className="crash-actions">
            <button className="tool primary" onClick={this.rescue} disabled={saved}>
              {saved ? t('crash.downloaded') : t('crash.download')}
            </button>
            <button className="tool" onClick={() => window.location.reload()}>
              {t('crash.reload')}
            </button>
          </div>

          <details className="crash-details">
            <summary>{t('crash.details')}</summary>
            <pre>
              {error.message}
              {info?.componentStack}
            </pre>
          </details>
        </div>
      </div>
    );
  }
}
