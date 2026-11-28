import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#f3efe6] flex items-center justify-center p-6"
        >
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-sm border border-[#e7e1d4] text-center space-y-4">
            <h2 className="text-lg font-extrabold text-[#0d0d0d]">
              تعذر إتمام العملية
            </h2>
            <p className="text-sm text-[#6b7280] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 rounded-2xl bg-[#dcb54e] text-[#0d0d0d] font-extrabold text-sm"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
