interface LoadErrorProps {
  message: string;
  onRetry: () => void;
}

export function LoadError({ message, onRetry }: LoadErrorProps) {
  return (
    <div className="wrap">
      <div className="loading">
        <p className="notice-error" role="alert">
          {message}
        </p>
        <p>
          <button className="btn btn-plain" type="button" onClick={onRetry}>
            Повторить
          </button>
        </p>
      </div>
    </div>
  );
}
