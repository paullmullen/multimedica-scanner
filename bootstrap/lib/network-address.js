"use strict";

const os = require("os");

function getPrimaryIpv4Address(interfaces = os.networkInterfaces()) {
  if (!interfaces || typeof interfaces !== "object") return null;
  const names = Object.keys(interfaces);
  const preferred = ["wlan0", "eth0", ...names.sort()].filter(
    (name, index, values) => values.indexOf(name) === index,
  );

  for (const name of preferred) {
    const addresses = Array.isArray(interfaces[name]) ? interfaces[name] : [];
    const match = addresses.find(
      (entry) =>
        entry &&
        (entry.family === "IPv4" || entry.family === 4) &&
        !entry.internal &&
        typeof entry.address === "string" &&
        entry.address.length > 0 &&
        entry.address.length <= 64,
    );
    if (match) return match.address;
  }

  return null;
}

module.exports = { getPrimaryIpv4Address };
