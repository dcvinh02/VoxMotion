/**
 * Present in every development-only module. The release build check
 * (scripts/check-release-bundle.mjs) fails if this text appears in the packaged app.
 */
export const DEV_ONLY_MARKER = '__VOXMOTION_DEV_ONLY__';
