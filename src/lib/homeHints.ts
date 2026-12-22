/** Presentation only: never changes serial readiness or sends hardware commands. */
export function homeHintsReady(connected: boolean, lineSync: number, disconnecting: boolean): boolean {
  return connected && lineSync >= 1 && !disconnecting;
}