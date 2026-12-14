import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

export type Power = "battery" | "ac" | "unknown";

export function parsePower(platform: string, raw: string): Power {
  const text = raw.trim();
  if (platform === "darwin") {
    if (text.startsWith("Now drawing from 'Battery Power'")) return "battery";
    if (text.startsWith("Now drawing from 'AC Power'")) return "ac";
  }

  if (platform === "win32") {
    if (text === "Online") return "ac";
    if (text === "Offline") return "battery";
  }

  return "unknown";
}

export async function linuxPower(root: string): Promise<Power> {
  const states: string[] = [];

  for (const entry of await readdir(root)) {
    const path = join(root, entry);
    if ((await readFile(join(path, "type"), "utf8")).trim() !== "Battery") continue;
    if ((await readFile(join(path, "scope"), "utf8").catch(() => "")).trim() === "Device") continue;
    states.push((await readFile(join(path, "status"), "utf8")).trim());
  }

  if (states.includes("Discharging")) return "battery";
  return states.every((status) => ["Charging", "Full", "Not charging"].includes(status))
    ? "ac"
    : "unknown";
}

export async function readPower(): Promise<Power> {
  try {
    if (process.platform === "linux") return await linuxPower("/sys/class/power_supply");
    const windows = process.platform === "win32";
    if (!windows && process.platform !== "darwin") return "unknown";
    const program = windows
      ? join(
          process.env.SystemRoot || "C:\\Windows",
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        )
      : "/usr/bin/pmset";
    const args = windows
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus.ToString()",
        ]
      : ["-g", "batt"];
    const { stdout } = await promisify(execFile)(program, args, {
      timeout: 5000,
      windowsHide: true,
      maxBuffer: 65536,
    });
    return parsePower(process.platform, stdout);
  } catch {
    return "unknown";
  }
}
