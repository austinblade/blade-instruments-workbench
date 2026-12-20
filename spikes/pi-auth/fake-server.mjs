// Spike-only fake of every endpoint the experiments need: Anthropic's OAuth
// token endpoint (with *rotating* refresh tokens: a used refresh token is
// revoked, as real providers do), GitHub's device flow and Copilot token/model
// endpoints, and a minimal Anthropic Messages SSE stream that records which
// credential each request carried. Nothing real, no secrets.
import { createServer } from "node:http";

export async function startFakeServer({ refreshDelayMs = 400 } = {}) {
	const log = [];
	const live = new Set(); // refresh tokens the fake provider still honours
	let gen = 0;
	let devicePolls = 0;
	const issue = (tag) => {
		gen++;
		const refresh = `fake-refresh-${gen}`;
		live.add(refresh);
		return { access_token: `fake-access-${gen}${tag ? "-" + tag : ""}`, refresh_token: refresh, expires_in: 3600 };
	};
	const seedRefresh = (token) => live.add(token);

	const server = createServer(async (req, res) => {
		let body = "";
		for await (const c of req) body += c;
		const host = req.headers["x-fake-host"] ?? "loopback";
		const path = new URL(req.url, "http://x").pathname;
		const json = (status, obj) => {
			res.writeHead(status, { "content-type": "application/json" });
			res.end(JSON.stringify(obj));
		};
		const entry = { at: Date.now(), host, method: req.method, path };
		log.push(entry);

		if (path === "/v1/oauth/token") {
			const p = JSON.parse(body || "{}");
			entry.grant = p.grant_type;
			if (p.grant_type === "authorization_code") {
				entry.code = p.code;
				if (p.code !== "fake-auth-code") return json(400, { error: "invalid_grant" });
				return json(200, issue("login"));
			}
			if (p.grant_type === "refresh_token") {
				entry.refreshToken = p.refresh_token;
				await new Promise((r) => setTimeout(r, refreshDelayMs)); // widen any race
				if (!live.has(p.refresh_token)) {
					entry.result = "invalid_grant (reused/revoked)";
					return json(400, { error: "invalid_grant" });
				}
				live.delete(p.refresh_token); // rotation: the old one is now dead
				const t = issue("refreshed");
				entry.result = `rotated -> ${t.refresh_token}`;
				return json(200, t);
			}
			return json(400, { error: "unsupported_grant_type" });
		}
		if (path === "/login/device/code") {
			return json(200, { device_code: "fake-device-code", user_code: "FAKE-1234", verification_uri: "https://github.com/login/device", interval: 1, expires_in: 60 });
		}
		if (path === "/login/oauth/access_token") {
			devicePolls++;
			entry.poll = devicePolls;
			if (devicePolls < 2) return json(200, { error: "authorization_pending" });
			return json(200, { access_token: "gho_FAKE_github_token", token_type: "bearer" });
		}
		if (path === "/copilot_internal/v2/token") {
			return json(200, { token: "tid=fake;exp=9999999999;proxy-ep=proxy.individual.githubcopilot.com;", expires_at: Math.floor(Date.now() / 1000) + 1800 });
		}
		if (path === "/models" && host.includes("githubcopilot")) {
			return json(200, { data: [{ id: "gpt-4o", model_picker_enabled: true, capabilities: { type: "chat", supports: { tool_calls: true } }, policy: { state: "enabled" } }] });
		}
		if (path.endsWith("/messages")) {
			const auth = req.headers["x-api-key"] ?? req.headers.authorization ?? null;
			entry.credential = auth; // fake values only
			res.writeHead(200, { "content-type": "text/event-stream" });
			const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
			ev("message_start", { message: { id: "msg_fake", type: "message", role: "assistant", model: "fake", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } });
			ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
			ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "ok" } });
			ev("content_block_stop", { index: 0 });
			ev("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } });
			ev("message_stop", {});
			return res.end();
		}
		entry.unhandled = true;
		json(404, { error: "fake server: unhandled" });
	});
	await new Promise((r) => server.listen(0, "127.0.0.1", r));
	const url = `http://127.0.0.1:${server.address().port}`;
	return { url, log, live, seedRefresh, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}
