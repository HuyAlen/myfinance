export type ImmersiveShellBlockers = {
  authenticated: boolean;
  wizardDone: boolean;
  tourDone: boolean;
  chromeOverlayOpen: boolean;
  aiOpen: boolean;
  fabSuppressed: boolean;
};

export function canEnterImmersiveShell(input: ImmersiveShellBlockers): boolean {
  return input.authenticated && input.wizardDone && input.tourDone &&
    !input.chromeOverlayOpen && !input.aiOpen && !input.fabSuppressed;
}
