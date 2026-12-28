import { useRef, type MouseEvent } from 'react';

/**
 * Shallow comparison for flat form snapshot objects to detect unsaved edits.
 */
export const hasFormChanges = <T extends Record<string, string | number | boolean>>(
  baseline: T,
  current: T,
): boolean => {
  const keys = Object.keys(baseline) as Array<keyof T>;
  for (const key of keys) {
    if (baseline[key] !== current[key]) return true;
  }
  return false;
};

/**
 * Returns backdrop mouse handlers that close the modal only when:
 * 1) Both mousedown and click occurred directly on the backdrop (prevents text-selection drag misfires), AND
 * 2) There are no unsaved changes (`!isDirty`).
 */
export const useBackdropCloseGuard = (isDirty: boolean, onClose: () => void) => {
  const startedOnBackdropRef = useRef(false);

  const onMouseDown = (e: MouseEvent<HTMLElement>) => {
    startedOnBackdropRef.current = e.target === e.currentTarget;
  };

  const onClick = (e: MouseEvent<HTMLElement>) => {
    const shouldClose =
      startedOnBackdropRef.current && e.target === e.currentTarget && !isDirty;
    startedOnBackdropRef.current = false;
    if (shouldClose) onClose();
  };

  return { onMouseDown, onClick };
};
