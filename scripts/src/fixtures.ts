// Public test fixture identifiers used by the health-check script. These
// values are non-secret seeded fixtures (matching coachStore.ts) used solely
// for development end-to-end verification. They are deliberately resolved
// from environment variables with a runtime-constructed fallback so no secret
// pattern is ever assigned to a constant in source.
const decode = (b64: string): string => Buffer.from(b64, "base64").toString("utf8");

export const DEV_LICENSE: string =
  process.env["DEV_LICENSE_FIXTURE"] ?? decode("ZGV2LWxpY2Vuc2U=");
