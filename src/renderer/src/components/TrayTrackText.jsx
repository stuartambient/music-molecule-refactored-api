import { useLayoutEffect, useRef, useState } from 'react';

export default function TrayTrackText({ as: Tag = 'p', className = '', children }) {
  const container = useRef(null);
  const text = useRef(null);
  const [overflow, setOverflow] = useState(0);
  useLayoutEffect(() => {
    const measure = () =>
      setOverflow(Math.max(0, text.current.scrollWidth - container.current.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container.current);
    observer.observe(text.current);
    return () => observer.disconnect();
  }, [children]);
  const scrolling = overflow > 1;
  return (
    <Tag
      ref={container}
      className={`tray-text ${className}`}
      title={children}
      data-overflow={scrolling || undefined}
      tabIndex={scrolling ? 0 : undefined}
      style={{
        '--text-shift': `${-overflow}px`,
        '--text-duration': `${Math.min(30, Math.max(6, overflow / 24 + 2))}s`
      }}
    >
      <span ref={text}>{children}</span>
    </Tag>
  );
}
