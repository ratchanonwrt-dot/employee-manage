/** Turning a browser's user-agent string into something an HR person can judge.
 *
 * This exists for one question: "is this the shop's tablet, or someone's own
 * phone?" A raw user-agent string is unreadable, so nobody checks it and the
 * approval step becomes a rubber stamp. "iPhone · Safari" is checkable at a
 * glance against what the shop says it uses.
 *
 * Deliberately small and approximate. User-agent strings lie, Android devices
 * rarely name a model, and iOS reports no version of the hardware at all — so
 * this is a hint to compare against the branch's other devices, never proof of
 * anything on its own. */

export interface ParsedDevice {
  /** "iPhone", "iPad", "Samsung SM-A546E", "Windows PC" — best effort. */
  device: string;
  /** "iOS 17", "Android 14", "Windows" */
  os: string;
  /** "Safari", "Chrome", "Line" */
  browser: string;
  /** One line for display: "iPhone · iOS 17 · Safari" */
  label: string;
}

export function parseUserAgent(ua: string | null | undefined): ParsedDevice {
  const unknown: ParsedDevice = { device: "ไม่ทราบ", os: "ไม่ทราบ", browser: "ไม่ทราบ", label: "ไม่ทราบรุ่นเครื่อง" };
  if (!ua) return unknown;

  let device = "ไม่ทราบ";
  let os = "ไม่ทราบ";

  const iosVersion = /OS (\d+)[_.]/.exec(ua)?.[1];
  if (/iPhone/i.test(ua)) {
    device = "iPhone";
    os = iosVersion ? `iOS ${iosVersion}` : "iOS";
  } else if (/iPad/i.test(ua)) {
    device = "iPad";
    os = iosVersion ? `iPadOS ${iosVersion}` : "iPadOS";
  } else if (/Android/i.test(ua)) {
    const androidVersion = /Android (\d+)/.exec(ua)?.[1];
    os = androidVersion ? `Android ${androidVersion}` : "Android";
    // Android puts the model between the build tag and the closing paren, e.g.
    // "...; SM-A546E Build/..." — worth showing when present, since it's the
    // one case where the model is actually identifiable.
    const model = /;\s*([^;)]+?)\s*(?:Build\/|\))/.exec(ua)?.[1]?.trim();
    device = model && model.length < 40 && !/^Android/i.test(model) ? model : "มือถือ Android";
  } else if (/Windows/i.test(ua)) {
    device = "คอมพิวเตอร์ (Windows)";
    os = "Windows";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    device = "Mac";
    os = "macOS";
  } else if (/Linux/i.test(ua)) {
    device = "คอมพิวเตอร์ (Linux)";
    os = "Linux";
  }

  // Order matters: most of these also claim to be Safari or Chrome.
  const browser = /Line\//i.test(ua)
    ? "LINE"
    : /FBAV|FBAN/i.test(ua)
      ? "Facebook"
      : /EdgA?\//i.test(ua)
        ? "Edge"
        : /OPR\//i.test(ua)
          ? "Opera"
          : /SamsungBrowser/i.test(ua)
            ? "Samsung Internet"
            : /CriOS|Chrome\//i.test(ua)
              ? "Chrome"
              : /Firefox|FxiOS/i.test(ua)
                ? "Firefox"
                : /Safari\//i.test(ua)
                  ? "Safari"
                  : "ไม่ทราบ";

  const parts = [device, os, browser].filter((p) => p !== "ไม่ทราบ");
  return { device, os, browser, label: parts.length ? parts.join(" · ") : unknown.label };
}
