import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { classify } from "../engine/mail/sort.js";

const root = join(import.meta.dirname, "..");
const code = readFileSync(join(root, "apps-script", "Code.js"), "utf8");

interface FakeMsg { id: string; from: string; subject: string; body: string; date: Date; starred?: boolean }
interface FakeThread { id: string; spam?: boolean; inbox?: boolean; labels: string[]; msgs: FakeMsg[] }

/** Apps Script services, just enough for sorter.js. */
function gmail(threads: FakeThread[], slackOk = true) {
  const props: Record<string, string> = { SLACK_BOT_TOKEN: "xoxb-test" };
  const posts: string[] = [];
  const triggers: string[] = [];
  const label = (name: string) => ({ getName: () => name });
  const ctx = createContext({
    console: { log: () => {} },
    JSON, Date, Math, Object, String, Number, Error, RegExp, Array,
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props[k] ?? null,
        setProperty: (k: string, v: string) => { props[k] = v; },
        setProperties: (o: Record<string, string>) => Object.assign(props, o),
      }),
    },
    Session: { getActiveUser: () => ({ getEmail: () => "her@gmail.com" }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((h) => ({ getHandlerFunction: () => h })),
      deleteTrigger: () => triggers.pop(),
      newTrigger: (h: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push(h) }) }) }),
    },
    UrlFetchApp: {
      fetch: (_url: string, o: { payload: string }) => {
        if (slackOk) posts.push((JSON.parse(o.payload) as { text: string }).text);
        return { getContentText: () => JSON.stringify(slackOk ? { ok: true } : { ok: false, error: "channel_not_found" }), getResponseCode: () => 200 };
      },
    },
    GmailApp: {
      getUserLabelByName: (n: string) => label(n),
      createLabel: (n: string) => label(n),
      search: () =>
        threads.map((t) => ({
          getId: () => t.id,
          isInSpam: () => !!t.spam,
          isInInbox: () => t.inbox !== false && !t.spam,
          getPermalink: () => `https://mail.google.com/mail/#all/${t.id}`,
          getLabels: () => t.labels.map(label),
          addLabel: (l: { getName: () => string }) => { if (!t.labels.includes(l.getName())) t.labels.push(l.getName()); },
          moveToArchive: () => { t.inbox = false; },
          moveToInbox: () => { t.spam = false; t.inbox = true; },
          getMessages: () =>
            t.msgs.map((m) => ({ getId: () => m.id, getFrom: () => m.from, getSubject: () => m.subject, getPlainBody: () => m.body, getDate: () => m.date, star: () => { m.starred = true; } })),
        })),
    },
  });
  runInContext(code, ctx);
  return { run: (fn: string) => runInContext(`${fn}()`, ctx) as Record<string, number>, props, posts, triggers };
}

const recent = (min: number) => new Date(Date.now() - min * 60000);
const reject = (id: string): FakeThread => ({ id, labels: [], msgs: [{ id: `m${id}`, from: "Upstart <no-reply@upstart.com>", subject: "Follow up from Upstart", body: "Thank you for applying. After careful consideration, we've decided to move forward with other candidates whose experience more closely aligns.", date: recent(30) }] });
const invite = (id: string): FakeThread => ({ id, labels: [], msgs: [{ id: `m${id}`, from: "Dana Lee <dana@acme.com>", subject: "Your application at Acme", body: "Hi Crystal, we'd like to schedule a phone screen. Please pick a time that works for you.", date: recent(20) }] });

describe("Gmail mail sorter (apps-script/Code.js)", () => {
  it("is built from the current sorting rules", () => {
    expect(code).toContain(readFileSync(join(root, "apps-script", "sorter.js"), "utf8"));
    expect(code).toContain("candidates whose");
  });

  it("posts invitations, archives rejections, leaves the rest", () => {
    const code6: FakeThread = { id: "t3", labels: [], msgs: [{ id: "m3", from: "Glassdoor <noreply@glassdoor.com>", subject: "Your verification code", body: "Your verification code is 123456", date: recent(10) }] };
    const ts = [reject("t1"), invite("t2"), code6];
    const g = gmail(ts);
    const kinds = g.run("setup");
    expect(kinds).toMatchObject({ rejection: 1, interview: 1 });
    expect(g.triggers).toEqual(["sortMail"]);
    expect(g.posts).toHaveLength(1);
    expect(g.posts[0]).toContain("Your application at Acme");
    expect(ts[0]!.inbox).toBe(false);
    expect(ts[0]!.labels).toEqual(["Daily Sync/Ret"]);
    expect(ts[1]!.labels).toEqual(["Daily Sync/Mülakat"]);
    expect(ts[1]!.msgs[0]!.starred).toBe(true);
    expect(ts[2]!.inbox).not.toBe(false); // verification codes stay in the inbox (the cloud reads them there)
    expect(ts[2]!.labels).toEqual([]);
  });

  it("never posts a mail twice, and a later mail in an invitation thread is shown even if it reads like a rejection-free note", () => {
    const ts = [invite("t2")];
    const g = gmail(ts);
    g.run("sortMail");
    g.run("sortMail");
    expect(g.posts).toHaveLength(1);
    ts[0]!.msgs.push({ id: "m2b", from: "Dana Lee <dana@acme.com>", subject: "Re: Your application at Acme", body: "Thanks, see you then.", date: recent(1) });
    g.run("sortMail");
    expect(g.posts).toHaveLength(2);
  });

  it("keeps a rejection in an invitation thread in the inbox", () => {
    const t = reject("t5");
    t.labels.push("Daily Sync/Mülakat");
    const g = gmail([t]);
    g.run("sortMail");
    expect(t.labels).toContain("Daily Sync/Ret");
    expect(t.inbox).not.toBe(false);
  });

  it("moves an invitation found in Spam back to the inbox, and skips her own replies", () => {
    const s = invite("t6");
    s.spam = true;
    const mine: FakeThread = { id: "t7", labels: [], msgs: [{ id: "m7", from: "Crystal <her@gmail.com>", subject: "Re: interview", body: "Tuesday works, are you available at 10?", date: recent(5) }] };
    const g = gmail([s, mine]);
    g.run("sortMail");
    expect(g.posts).toHaveLength(1);
    expect(s.spam).toBe(false);
  });

  it("does not mark a mail handled when Slack refuses it (tried again next time)", () => {
    const g = gmail([invite("t8")], false);
    expect(() => g.run("sortMail")).toThrow(/Slack/);
    expect(g.props.seen ?? "[]").toBe("[]");
  });

  it("refuses to start without the Slack token", () => {
    const g = gmail([]);
    delete g.props.SLACK_BOT_TOKEN;
    expect(() => g.run("setup")).toThrow(/SLACK_BOT_TOKEN/);
  });

  it("sorts like the GitHub check", () => {
    const m = { from: "x@y.com", subject: "Update", text: "Unfortunately the position has been filled with another candidate." };
    expect(classify(m)).toBe("rejection");
  });
});
