// Sunucudan dış adres çeker. Adres kullanıcıdan geldiği için yalnızca genel internete çıkılır (SSRF koruması).
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const MAX_REDIRECTS = 5;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, bits, "ipv4");

/** IPv6'da yalnızca genel adresler (2000::/3); 6to4, Teredo ve belge aralıkları hariç */
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");

export function isPublicIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  return family === 6 && publicV6.check(ip, "ipv6") && !blockedV6.check(ip, "ipv6");
}

/** Denetim bağlantının kullandığı çözümlemenin içinde yapılır: sonradan başka IP'ye dönülemez (DNS rebinding) */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, found) => {
    const ok = (found as LookupAddress[] | undefined)?.filter((a) => isPublicIp(a.address)) ?? [];
    if (err || !ok.length) return callback(err ?? new Error("İzin verilmeyen adres"), "", 4);
    if (options.all) callback(null, ok);
    else callback(null, ok[0].address, ok[0].family);
  });
};

function get(url: URL, accept: string, signal: AbortSignal): Promise<IncomingMessage> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!/^https?:$/.test(url.protocol) || url.port || (isIP(host) && !isPublicIp(host))) throw new Error("İzin verilmeyen adres");
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      lookup: safeLookup,
      signal,
      headers: {
        "User-Agent": "Mozilla/5.0",
        Accept: accept,
        "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.7",
        "Accept-Encoding": "gzip, deflate, br",
      },
    }, resolve);
    req.on("error", reject);
    req.end();
  });
}

async function readBody(res: IncomingMessage, maxBytes: number): Promise<{ body: Buffer; truncated: boolean }> {
  const encoding = res.headers["content-encoding"];
  const unzip = encoding === "br" ? createBrotliDecompress() : encoding === "gzip" ? createGunzip() : encoding === "deflate" ? createInflate() : null;
  if (unzip) {
    res.on("error", (e) => unzip.destroy(e));
    res.pipe(unzip);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of unzip ?? res) {
      chunks.push(chunk as Buffer);
      size += (chunk as Buffer).length;
      if (size >= maxBytes) break;
    }
  } finally {
    res.destroy();
  }
  return { body: Buffer.concat(chunks), truncated: size >= maxBytes };
}

export type Fetched = { url: URL; status: number; type: string; body: Buffer; truncated: boolean };

/**
 * Yönlendirmeleri izler; her adım yeniden denetlenir. `maxBytes`'a ulaşınca okuma kesilir.
 * `wanted` false dönerse gövde hiç indirilmez. Adres, bağlantı ya da zaman aşımı hatasında fırlatır.
 */
export async function fetchPublic(
  address: string,
  { accept, signal, maxBytes, wanted }: { accept: string; signal: AbortSignal; maxBytes: number; wanted?: (status: number, type: string) => boolean },
): Promise<Fetched> {
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await get(url, accept, signal);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    const type = res.headers["content-type"] ?? "";
    if (wanted && !wanted(status, type)) {
      res.destroy();
      return { url, status, type, body: Buffer.alloc(0), truncated: false };
    }
    return { url, status, type, ...(await readBody(res, maxBytes)) };
  }
  throw new Error("Çok fazla yönlendirme");
}
