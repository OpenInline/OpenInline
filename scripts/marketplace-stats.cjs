// Read public metadata only. Keep the release history outside the checkout.
const { appendFileSync, mkdirSync } = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");
const { name, publisher, version } = require("../package.json");

async function snapshot() {
  const id = `${publisher}.${name}`;
  const response = await fetch(
    "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery",
    {
      method: "POST",
      headers: {
        Accept: "application/json;api-version=7.2-preview.1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filters: [{ criteria: [{ filterType: 7, value: id }] }],
        flags: 1 | 256 | 512, // Include versions and statistics, latest version only.
      }),
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok) throw Error(`Marketplace returned HTTP ${response.status}`);

  const { results } = await response.json();
  const extension = results[0]?.extensions.find(
    (item) => item.publisher.publisherName === publisher && item.extensionName === name,
  );
  const listedVersion = extension?.versions[0]?.version;
  if (!listedVersion) throw Error(`Missing Marketplace version for ${id}`);

  function count(key) {
    const value = extension.statistics?.find((entry) => entry.statisticName === key)?.value;
    if (!Number.isSafeInteger(value) || value < 0) throw Error(`Invalid Marketplace count: ${key}`);
    return value;
  }

  const record = {
    utc: new Date().toISOString(),
    release: `v${version}`,
    listedVersion,
    installs: count("install"),
    updates: count("updateCount"),
    downloads: count("downloadCount"),
  };
  const directory = join(homedir(), ".local", "state", "openinline", "marketplace");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "stats.jsonl");
  appendFileSync(file, JSON.stringify(record) + "\n", { mode: 0o600 });
  console.log(record, file);
}

snapshot().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
