import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function ViewportDialog({ title, onDismiss, children, fullscreen = false }: {
  title: string;
  onDismiss: () => void;
  children: ReactNode;
  fullscreen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} aria-label={title}
    className={fullscreen ? 'rm-viewport-dialog rm-viewport-full' : 'rm-viewport-dialog'}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === ref.current) onDismiss(); }}>
    {children}
  </dialog>;
}
