import "server-only";
import { lookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { AiError } from "./gemini";

const MAX_BYTES = 15 * 1024 * 1024;

// The server fetches addresses that people type in, so it must never be usable
// to reach this machine, the private network or a cloud metadata service.
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, bits, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) {
  blocked.addSubnet(net, bits, "ipv6");
}

export function isPublicAddress(ip: string) {
  const version = isIP(ip);
  if (version === 4) return !blocked.check(ip, "ipv4");
  // Only ordinary global addresses: this leaves out mapped, local and link-local ones.
  return version === 6 && globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

const refused = () => new AiError("That address isn't on the public web.", 400);

// Checked at connection time, so a name can't pass the check and then point elsewhere.
const publicLookup: LookupFunction = (host, options, callback) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    const addresses = (found as LookupAddress[] | undefined) ?? [];
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) return callback(refused(), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function get(url: URL, signal: AbortSignal) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    send(url, {
      lookup: publicLookup,
      signal,
      agent: false,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; DocLLM)",
        Accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.1",
        "Accept-Encoding": "identity",
      },
    }, resolve).on("error", reject).end();
  });
}

export async function fetchPage(address: string, signal: AbortSignal) {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`);
  } catch {
    throw new AiError("That isn't a web address. It should look like example.com/article.", 400);
  }
  for (let hop = 0; hop < 6; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw refused();
    if ((url.port && url.port !== "80" && url.port !== "443") || url.username) throw refused();
    // Literal addresses skip the lookup above, so they are checked here.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !isPublicAddress(host)) throw refused();

    const res = await get(url, signal).catch((e) => {
      if (e instanceof AiError) throw e;
      throw new AiError("That page couldn't be reached. Check the address.", 502);
    });
    const status = res.statusCode!;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      throw new AiError(`That site refused to share the page (${status}).`, 502);
    }
    const type = (res.headers["content-type"] ?? "text/html").toLowerCase();
    if (!/^(text\/html|application\/xhtml\+xml|text\/plain|application\/pdf)/.test(type)) {
      res.destroy();
      throw new AiError("That link isn't a web page, text or PDF.", 415);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res) {
      size += chunk.length;
      if (size > MAX_BYTES) {
        res.destroy();
        throw new AiError("That page is over 15 MB. Download it and add the file instead.", 413);
      }
      chunks.push(chunk);
    }
    return { url: url.href, type, data: Buffer.concat(chunks) };
  }
  throw new AiError("That page redirects too many times.", 502);
}
