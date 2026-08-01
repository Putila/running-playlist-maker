import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import Icon from './Icon.tsx';

interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Bottom sheet for secondary detail and settings. Closes on Escape and on
 * backdrop tap, and locks nothing else on the page because the shell already
 * owns scrolling.
 *
 * Rendered through a portal to document.body, which is load-bearing rather than
 * tidiness: every caller nests this inside a screen, and the map-style sheet sat
 * inside `.map-panel-full` (position: fixed; z-index: 950). That ancestor forms
 * a stacking context, so the sheet's own z-index was resolved *inside* it and no
 * value could lift it above the map — tapping the layers button appeared to do
 * nothing. The screen-enter keyframe's transform is a second trap: a transformed
 * ancestor becomes the containing block for fixed children, which clipped the
 * sheet to the panel for the animation's duration. The portal escapes both.
 */
export default function Sheet({ open, title, onClose, children }: SheetProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-header">
          <h2 className="sheet-title">{title}</h2>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}
