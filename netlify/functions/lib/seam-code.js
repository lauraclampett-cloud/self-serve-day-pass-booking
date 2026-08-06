// Creates a time-bound Seam access code on the configured lock. Reads the
// code length the device actually supports rather than assuming, since
// different lock models support different lengths.
const { Seam } = require("seam");

async function createTimeBoundCode({ name, startsAt, endsAt }) {
  const apiKey = process.env.SEAM_API_KEY;
  const deviceId = process.env.SEAM_DEVICE_ID;
  if (!apiKey || !deviceId) {
    throw new Error("Missing SEAM_API_KEY or SEAM_DEVICE_ID.");
  }

  const seam = new Seam({ apiKey });
  const lock = await seam.locks.get({ device_id: deviceId });

  const supported = lock.properties?.supported_code_lengths;
  const codeLength = Array.isArray(supported) && supported.length > 0
    ? (supported.includes(6) ? 6 : supported[0])
    : 6;

  const code = Array.from({ length: codeLength }, () => Math.floor(Math.random() * 10)).join("");

  const accessCode = await seam.accessCodes.create({
    device_id: deviceId,
    name,
    code,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
  });

  return { accessCodeId: accessCode.access_code_id, code: accessCode.code };
}

module.exports = { createTimeBoundCode };
