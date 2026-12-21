interface KioskEnvironment {
  demoBuild: boolean;
  hasDevice: boolean;
  userAgent: string;
  previewPath: boolean;
  menuId: string | null;
  devClient?: string;
}

export function getKioskMode(env: KioskEnvironment) {
  // A failed Electron preload must still block ordering on a physical kiosk.
  const nativeKiosk = env.hasDevice || /\bElectron\//i.test(env.userAgent);
  const allowPreview = !nativeKiosk && (env.previewPath || env.demoBuild);
  const previewMenu = allowPreview ? env.menuId || "" : "";
  const previewClient = previewMenu || (!nativeKiosk && env.devClient) || "";
  const preview = env.demoBuild || !nativeKiosk;
  const hostedDemo = preview && !previewClient;
  return { hostedDemo, preview, previewClient, previewMenu };
}
