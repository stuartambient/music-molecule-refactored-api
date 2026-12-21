import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import '../style/PageHelp.css';

export default function InfoDialog({
  title,
  onClose,
  children,
  className = '',
  closeLabel = 'Close help'
}) {
  const dialog = useRef(null);
  const heading = useId();
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className={`info-dialog ${className}`}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <header className="info-dialog-header">
        <h2 id={heading}>{title}</h2>
        <button
          type="button"
          className="info-dialog-close"
          onClick={onClose}
          aria-label={closeLabel}
        >
          ×
        </button>
      </header>
      <div className="info-dialog-body">{children}</div>
    </dialog>,
    document.body
  );
}
