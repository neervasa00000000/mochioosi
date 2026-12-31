export type MascotController = {
  lookAt(x: number, y: number): void;
  reset(): void;
  blinkNow(): void;
  wiggle(): void;
  destroy(): void;
};
export function attachMochiMascot(
  canvas: HTMLCanvasElement,
  options?: {
    blink?: boolean;
    ears?: boolean;
    tail?: boolean;
    trackGlobal?: boolean;
    maxShift?: number;
  },
): Promise<MascotController>;
export function gazeOffset(
  px: number,
  py: number,
  cx: number,
  cy: number,
  max?: number,
  dead?: number,
): [number, number];
