// Spike-only preload (`node --import ./fake-net.mjs`). pi hard-codes its OAuth
// endpoints (platform.claude.com, github.com, api.*.githubcopilot.com) and
// offers no override, so this rewrites `fetch` to those hosts onto the local
// fake server in $FAKE_NET_URL. Any other non-loopback fetch is refused, so the
// spike can never reach a real provider. One `[fake-net]` line on stderr each.
const target = process.env.FAKE_NET_URL;
const FAKE_HOSTS = new Set(["platform.claude.com", "claude.ai", "github.com", "api.github.com", "api.individual.githubcopilot.com"]);
const realFetch = globalThis.fetch;

function wrapped(input, init = {}) {
	const req = input instanceof Request ? input : null;
	const url = new URL(req ? req.url : String(input));
	if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init);
	if (target && FAKE_HOSTS.has(url.hostname)) {
		const to = new URL(url.pathname + url.search, target);
		const headers = new Headers(init.headers ?? req?.headers);
		headers.set("x-fake-host", url.hostname);
		process.stderr.write(`[fake-net] ${init.method ?? req?.method ?? "GET"} ${url.hostname}${url.pathname} -> fake\n`);
		return realFetch(to, { ...init, headers, method: init.method ?? req?.method, body: init.body ?? req?.body, duplex: "half" });
	}
	process.stderr.write(`[fake-net] BLOCKED ${url.href}\n`);
	return Promise.reject(new TypeError(`fake-net: blocked ${url.hostname}`));
}
Object.defineProperty(globalThis, "fetch", {
	configurable: true,
	get: () => wrapped,
	set: () => process.stderr.write("[fake-net] someone tried to replace globalThis.fetch (ignored)\n"),
});
