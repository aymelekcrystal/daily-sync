import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { root } from "./helpers.js";

// the background's side of an emailed code: which mail counts, and which page may have the code (made-up mails)
type Mail = { id?: string; subject: string; text: string; name?: string; from: string; ago?: number };
const HER = "her.jobs@example.com";
const entry = (m: Mail, i: number) => `<entry><title>${m.subject}</title><summary>${m.text}</summary><issued>${new Date(Date.now() - (m.ago ?? 5) * 1000).toISOString()}</issued><id>${m.id ?? "m" + i}</id><author><name>${m.name ?? ""}</name><email>${m.from}</email></author></entry>`;

function load(mails: Mail[], account = 1) {
  const mem = { local: { token: "t" } as Record<string, unknown>, session: {} as Record<string, unknown> };
  const area = (s: Record<string, unknown>) => ({
    get: async (k: string | string[]) => Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in s).map((x) => [x, structuredClone(s[x])])),
    set: async (o: Record<string, unknown>) => { Object.assign(s, structuredClone(o)); },
    remove: async (k: string) => { delete s[k]; },
  });
  const ev = () => ({ addListener() {} });
  const chrome = { storage: { local: area(mem.local), session: area(mem.session) }, tabs: { onRemoved: ev() }, alarms: { create() {}, onAlarm: ev() }, action: {},
    runtime: { onInstalled: ev(), onStartup: ev(), onMessage: ev(), getManifest: () => ({ version: "0" }), getURL: (f: string) => "ext://" + f } };
  const jobs = [
    { id: "o1", company: "Northwind Casinos, Inc.", url: "https://abcd.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/1" },
    { id: "o2", company: "Fabrikam Group", url: "https://efgh.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/2" },
    { id: "c1", company: "Contoso", url: "https://careers.contoso.com/jobs/3" },
  ];
  const fetch = async (u: string) => {
    const m = /mail\.google\.com\/mail\/u\/(\d)\/feed/.exec(u);
    if (m) return { ok: true, text: async () => `<feed><title>Gmail - Inbox for ${Number(m[1]) === account ? HER : "other@example.com"}</title>${Number(m[1]) === account ? mails.map(entry).join("") : entry({ subject: "Your code", text: "This code: 999999", name: "Northwind", from: "x@oracle.com" }, 9)}</feed>` };
    if (u.startsWith("ext://")) return { ok: false };
    return { ok: true, json: async () => ({ jobs, ctx: { profile: { person: { email: HER } } } }) };
  };
  const ctx = vm.createContext({ chrome, fetch, URL, Date, Promise, setTimeout, btoa, unescape, encodeURIComponent, console, structuredClone });
  vm.runInContext(readFileSync(join(root, "extension/background.js"), "utf8") + "\nglobalThis.h = handle;", ctx);
  const h = (ctx as unknown as { h(m: object, s: object): Promise<{ ok: boolean; data: { code?: string; why?: string } | null }> }).h;
  let tab = 0;
  const ask = async (job: string, url: string, length = 6, since = Date.now() - 30_000) => {
    const id = ++tab;
    mem.session["tab" + id] = job + "\n1\nt";
    return (await h({ type: "mail:code", length, since }, { tab: { id }, url })).data;
  };
  return { ask, mem };
}
const O1 = "https://abcd.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/1/apply/email";
const O2 = "https://efgh.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/2/apply/email";
const code = (n: string) => `Hello, Just one more step before you get started. You must confirm your identity using the one-time pass code : ${n} Note : This code will expire in 10 minutes.`;

describe("a code mailed by the site", () => {
  it("is read from the application Gmail (whichever account number it has), from the company's own address, and given once", async () => {
    const { ask, mem } = load([{ subject: "Confirm your identity", text: code("482913"), name: "Northwind Careers", from: "careers@northwind.com" }]);
    expect(await ask("o1", O1)).toEqual({ code: "482913" });
    expect(await ask("o1", O1)).toEqual({ code: "" });
    expect(JSON.stringify(mem)).not.toContain("482913");
  });

  it("the wordings seen in real mail: the code is told apart from a job number and other numbers", async () => {
    for (const [subject, text] of [
      ["Confirm your identity for job Automation Tester - 21725", "Hello, We need you to confirm your identity so that your job application is considered for the job Automation Tester - 21725. Confirm your identity using this code: 482913. The code expires in"],
      ["Take action to confirm your identity", "Please use this code to confirm your identity on our careers site: 482913 This verification code will expire in 10 minutes."],
      ["Confirm your identity", "Just one more step: please confirm your identity using the one-time pass code. 482913 Note"],
      ["Here's your verification code", "Verification code 482913 This code expires in 15."],
      ["482913 is your verification code", "It expires in 5 minutes."],
    ] as const) expect(await load([{ subject, text, name: "Northwind", from: "x.sender@workflow.mail.us2.cloud.oracle.com" }]).ask("o1", O1)).toEqual({ code: "482913" });
  });

  it("a code of another service or company is never given to the page", async () => {
    const other = [{ subject: "Sudo email verification code", text: "Here is your authentication code: 14182899 This code is valid", name: "GitHub", from: "noreply@github.com" },
      { subject: "Confirm your identity", text: code("777777"), name: "Fabrikam Careers", from: "jobs@fabrikam.com" }];
    expect(await load(other).ask("o1", O1, 0)).toEqual({ code: "" });
    // two companies on one system at the same moment: each gets the mail that names it; unnamed ones are nobody's
    const two = [{ subject: "Confirm your identity", text: code("111111"), name: "Fabrikam", from: "a@oracle.com" }, { subject: "Confirm your identity", text: code("222222"), name: "Northwind", from: "b@oracle.com" }];
    const l = load(two);
    expect(await l.ask("o1", O1)).toEqual({ code: "222222" });
    expect(await l.ask("o2", O2)).toEqual({ code: "111111" });
    expect(await load(two.map((m, i) => ({ ...m, name: "Talent " + i }))).ask("o1", O1)).toEqual({ code: "" });
  });

  it("nothing goes to a page that is not the posting's own site, to plain http, or to a tab without a posting", async () => {
    const mails = [{ subject: "Confirm your identity", text: code("482913"), name: "Northwind Contoso", from: "careers@northwind.com" }];
    const l = load(mails);
    expect(await l.ask("o1", "https://evil.example.net/job/1")).toBeNull();
    expect(await l.ask("o1", O2)).toBeNull();
    expect(await l.ask("o1", O1.replace("https", "http"))).toBeNull();
    expect(await l.ask("", O1)).toBeNull();
    expect(await l.ask("c1", "https://apply.contoso.com/jobs/3")).toEqual({ code: "482913" }); // the company's own site
  });

  it("an older mail does not count; no sign-in and a cut-off preview are said", async () => {
    expect(await load([{ subject: "Confirm your identity", text: code("482913"), name: "Northwind", from: "a@northwind.com", ago: 400 }]).ask("o1", O1)).toEqual({ code: "" });
    expect((await load([], 7).ask("o1", O1))!.why).toMatch(/not signed in/);
    expect((await load([{ subject: "Please confirm your identity", text: "To continue with your application, please confirm", name: "Northwind", from: "a@northwind.com" }]).ask("o1", O1))!.why).toMatch(/preview/);
  });
});
