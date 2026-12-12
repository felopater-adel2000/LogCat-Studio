import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const DEFAULT_RATIO = 0.57;
const MIN_PANE_WIDTH = 360;

export function InspectionWorkspace({ children: [list, details] }: { children: [ReactNode, ReactNode] }) {
  const workspace = useRef<HTMLDivElement>(null);
  const grabOffset = useRef(0);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(DEFAULT_RATIO);

  useLayoutEffect(() => {
    const element = workspace.current!;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Retain the preferred split when a smaller window temporarily limits it.
  const min = width ? Math.min(MIN_PANE_WIDTH / width, 0.5) : 0;
  const clamp = (value: number) => Math.max(min, Math.min(1 - min, value));
  const current = clamp(ratio);
  const style = { '--list-width': `${current * 100}%` } as CSSProperties;

  return <div className="inspection-workspace" ref={workspace} style={style}>
    {list}
    <div
      className="pane-divider"
      role="separator"
      tabIndex={0}
      aria-label="Request list width"
      aria-orientation="vertical"
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round((1 - min) * 100)}
      aria-valuenow={Math.round(current * 100)}
      title="Drag or use left and right arrows to resize. Double-click to reset."
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        const divider = event.currentTarget;
        grabOffset.current = event.clientX - divider.getBoundingClientRect().left;
        divider.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!event.isPrimary || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const bounds = workspace.current!.getBoundingClientRect();
        setRatio(clamp((event.clientX - bounds.left - grabOffset.current) / bounds.width));
      }}
      onDoubleClick={() => setRatio(DEFAULT_RATIO)}
      onKeyDown={event => {
        switch (event.key) {
          case 'ArrowLeft': setRatio(clamp(current - 0.02)); break;
          case 'ArrowRight': setRatio(clamp(current + 0.02)); break;
          case 'Home': setRatio(min); break;
          case 'End': setRatio(1 - min); break;
          default: return;
        }
        event.preventDefault();
      }}
    />
    {details}
  </div>;
}
