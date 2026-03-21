export type PermissionCapability =
  | "screen"
  | "input"
  | "file_browser"
  | "clipboard"
  | "microphone";
export type PermissionState = "allowed" | "degraded" | "blocked";
export type CapabilityStatus = "allowed" | "degraded" | "blocked";
export type PermissionPlatform = "web" | "mac" | "windows";

export interface PlainEnglishResult {
  kind: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
}

export interface PermissionEvaluation {
  platform: PermissionPlatform;
  state: PermissionState;
  fullAccessEnabledByDefault: true;
  capabilities: Record<PermissionCapability, CapabilityStatus>;
  missingPrimary: PermissionCapability[];
  missingOptional: PermissionCapability[];
  notice: PlainEnglishResult;
}

export declare const permissionCapabilities: readonly PermissionCapability[];
export declare const primaryCapabilities: readonly PermissionCapability[];
export declare const optionalCapabilities: readonly PermissionCapability[];
export declare const permissionStates: readonly PermissionState[];

export declare function evaluatePermissions(input: {
  platform: PermissionPlatform;
  checks?: Partial<Record<PermissionCapability, boolean>>;
}): PermissionEvaluation;

export declare function evaluateFileBrowserPath(input: {
  platform: PermissionPlatform;
  checks?: Partial<Record<PermissionCapability, boolean>>;
  rootPaths?: string[];
  targetPath: string;
}): {
  allowed: boolean;
  reason: "allowed" | "permission_blocked" | "traversal_blocked" | "path_blocked";
  normalizedPath: string | null;
  allowedRoots: string[];
  result: PlainEnglishResult;
};
