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
      message: error?.message || 'Ocurrió un error inesperado.',
    };
  }

  override render() {
    if (this.state.hasError) {
      let friendlyMessage =
        'No pudimos completar esta acción. Por favor recarga la página o intenta nuevamente.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage =
            parsed.error.includes('Quota exceeded')
              ? 'Se alcanzó el límite diario gratuito de lecturas en Firestore. Se restablecerá mañana.'
              : `Error de permisos o datos (${parsed.operationType || 'operación'}). Verifica tu sesión e intenta nuevamente.`;
        }
      } catch {
        if (this.state.message) {
          friendlyMessage = this.state.message;
        }
      }

      return (
        <div className="min-h-screen bg-[#FCFAFE] text-[#1E1B24] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E7DCF5] rounded-2xl p-8 text-center">
            <h2 className="font-display text-2xl font-semibold text-[#1E1B24] mb-3">
              Algo salió mal en Skarlata DyA
            </h2>
            <p className="text-sm text-[#5A506B] leading-relaxed mb-6">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#7852B2] hover:bg-[#603D96] text-white text-sm font-medium rounded-xl transition-colors min-h-[44px]"
            >
              Recargar tienda
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
