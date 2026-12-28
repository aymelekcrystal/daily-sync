/**
 * Minimal Slack Web API client (bot token, polling, no public server; design 7). Only the calls we use.
 * Files use the current upload flow (getUploadURLExternal + completeUploadExternal; files.upload is retired).
 */
export interface SlackMessage {
  ts: string;
  user?: string;
  text?: string;
  thread_ts?: string;
  reactions?: { name: string; users: string[]; count: number }[];
  files?: { id: string }[];
  bot_id?: string;
}

export class Slack {
  constructor(
    private token = process.env.SLACK_BOT_TOKEN ?? "",
    private base = "https://slack.com/api/",
  ) {
    if (!token) throw new Error("SLACK_BOT_TOKEN is not set");
  }

  private async call<T>(method: string, body: Record<string, unknown>, form = false): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      // a passing network error ("fetch failed") is tried again like a rate limit: one of them aborted a whole run
      const r = await fetch(this.base + method, {
        method: "POST",
        headers: form
          ? { Authorization: `Bearer ${this.token}`, "Content-Type": "application/x-www-form-urlencoded" }
          : { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json; charset=utf-8" },
        body: form ? new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)])).toString() : JSON.stringify(body),
      }).catch((e: unknown) => { if (attempt === 2) throw e; return null; });
      if (!r || r.status >= 500) {
        if (r && attempt === 2) throw new Error(`slack ${method}: HTTP ${r.status}`);
        await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
        continue;
      }
      if (r.status === 429) {
        await new Promise((res) => setTimeout(res, (Number(r.headers.get("retry-after")) || 2) * 1000));
        continue;
      }
      const j = (await r.json()) as { ok: boolean; error?: string } & T;
      if (!j.ok) throw new Error(`slack ${method}: ${j.error}`);
      return j;
    }
    throw new Error(`slack ${method}: rate limited`);
  }

  async post(channel: string, text: string, thread_ts?: string, blocks?: unknown[]): Promise<string> {
    const r = await this.call<{ ts: string }>("chat.postMessage", { channel, text, thread_ts, unfurl_links: false, unfurl_media: false, ...(blocks ? { blocks } : {}) });
    return r.ts;
  }

  async update(channel: string, ts: string, text: string, blocks?: unknown[]): Promise<void> {
    await this.call("chat.update", { channel, ts, text, ...(blocks ? { blocks } : { blocks: [] }) });
  }

  /** Add the bot's own reaction (needs the reactions:write scope). */
  async react(channel: string, ts: string, name: string): Promise<void> {
    await this.call("reactions.add", { channel, timestamp: ts, name });
  }

  /** Delete one of the bot's own messages (its thread files stay unless deleted too). */
  async remove(channel: string, ts: string): Promise<void> {
    await this.call("chat.delete", { channel, ts });
  }

  /** Delete a review completely: the bot's files and replies in its thread first (a root deleted alone leaves
   *  "This message was deleted" with the thread under it), then the message. */
  async removeThread(channel: string, ts: string): Promise<void> {
    const msgs = await this.replies(channel, ts).catch(() => [] as SlackMessage[]);
    for (const m of msgs) {
      if (m.ts === ts) continue;
      for (const f of m.files ?? []) await this.call("files.delete", { file: f.id }).catch(() => {});
      if (m.bot_id || !m.user) await this.remove(channel, m.ts).catch(() => {});
    }
    await this.remove(channel, ts);
  }

  /** Upload a file into a thread (or, without thread_ts, as its own message with an optional comment). */
  async upload(channel: string, thread_ts: string | undefined, filename: string, bytes: Uint8Array, title?: string, comment?: string): Promise<void> {
    const u = await this.call<{ upload_url: string; file_id: string }>("files.getUploadURLExternal", { filename, length: bytes.length }, true);
    const put = await fetch(u.upload_url, { method: "POST", body: new Blob([new Uint8Array(bytes)]) });
    if (!put.ok) throw new Error(`slack upload: HTTP ${put.status}`);
    await this.call("files.completeUploadExternal", { files: [{ id: u.file_id, title: title ?? filename }], channel_id: channel, ...(thread_ts ? { thread_ts } : {}), ...(comment ? { initial_comment: comment } : {}) });
  }

  async replies(channel: string, ts: string): Promise<SlackMessage[]> {
    const r = await this.call<{ messages: SlackMessage[] }>("conversations.replies", { channel, ts, limit: 200 }, true);
    return r.messages;
  }

  async message(channel: string, ts: string): Promise<SlackMessage | undefined> {
    const r = await this.call<{ messages: SlackMessage[] }>("conversations.history", { channel, latest: ts, oldest: ts, inclusive: true, limit: 1 }, true);
    return r.messages[0];
  }

  /** Whether the bot is in the channel (read only, posts nothing). */
  async isMember(channel: string): Promise<boolean> {
    const r = await this.call<{ channel: { is_member?: boolean } }>("conversations.info", { channel }, true);
    return !!r.channel.is_member;
  }

  /** Channels the bot can see (public and the private ones it was added to): name -> id and whether it is in it. */
  async channels(): Promise<{ id: string; name: string; is_member?: boolean }[]> {
    const out: { id: string; name: string; is_member?: boolean }[] = [];
    let cursor = "";
    for (let page = 0; page < 20; page++) {
      const r = await this.call<{ channels: { id: string; name: string; is_member?: boolean }[]; response_metadata?: { next_cursor?: string } }>(
        "conversations.list", { types: "public_channel,private_channel", exclude_archived: true, limit: 200, ...(cursor ? { cursor } : {}) }, true);
      out.push(...r.channels);
      cursor = r.response_metadata?.next_cursor ?? "";
      if (!cursor) break;
    }
    return out;
  }

  async history(channel: string, oldest: string): Promise<SlackMessage[]> {
    const r = await this.call<{ messages: SlackMessage[] }>("conversations.history", { channel, oldest, limit: 200 }, true);
    return r.messages;
  }
}
