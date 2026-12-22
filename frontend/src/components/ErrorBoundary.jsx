import React from 'react';
import { Link } from 'react-router-dom';
import { XIcon } from './Icons';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering issue occurred.'
    };
  }

  componentDidCatch(error, info) {
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, info);
    }
  }

  componentDidUpdate(prevProps) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.resetBoundary();
    }
  }

  resetBoundary = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      compact = false,
      fallbackTitle = 'Something went wrong',
      fallbackMessage = 'This section encountered an unexpected error. You can retry without losing your session.',
      backTo = '/dashboard',
      backLabel = 'Return to Dashboard'
    } = this.props;

    return (
      <div
        role="alert"
        className={`${
          compact ? 'p-8 sm:p-10' : 'min-h-[60vh] flex items-center justify-center p-6'
        } bg-[#fafcf9] text-[#0f2317]`}
      >
        <div className="bg-white rounded-3xl border border-red-200 p-6 sm:p-8 max-w-lg w-full mx-auto text-center shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <XIcon className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0f2317]">{fallbackTitle}</h2>
            <p className="text-xs sm:text-sm text-[#55695b]">{fallbackMessage}</p>
            {this.state.errorMessage && (
              <p className="text-[11px] font-mono text-red-700 bg-red-50 rounded-xl px-3 py-2 break-words mt-2">
                {this.state.errorMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.resetBoundary}
              className="px-5 py-2.5 rounded-full bg-[#c3f53c] hover:bg-[#b0e828] text-[#0f2d1e] text-xs sm:text-sm font-extrabold cursor-pointer transition-colors"
            >
              Try Again
            </button>
            {!compact && (
              <Link
                to={backTo}
                className="px-5 py-2.5 rounded-full bg-[#0f2d1e] hover:bg-[#1a442e] text-white text-xs sm:text-sm font-bold"
              >
                {backLabel}
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }
}
