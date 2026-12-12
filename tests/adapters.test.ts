import { describe, expect, it } from "vitest";
import { adapterFor, formTarget } from "../engine/forms/adapters.js";
import { FeedJob } from "../engine/core/types.js";

const job = (o: Partial<FeedJob>) => FeedJob.parse({ id: "x", ats: "jazzhr", title: "QA", company: "Acme", url: "https://acme.applytojob.com/apply/jobs/details/abc", posted: "2026-12-10", kind: "ok", ...o });

describe("formTarget", () => {
  it("treats postings found through a dataset (stapply, feashliaa) as the employer's own page", () => {
    expect(formTarget(job({ via: "stapply" }))).toEqual({ ats: "jazzhr", url: "https://acme.applytojob.com/apply/jobs/details/abc" });
    expect(formTarget(job({ via: "feashliaa", ats: "join" }))?.ats).toBe("join");
    expect(formTarget(job({ via: "direct" }))?.ats).toBe("jazzhr");
  });
  it("platform postings: only with a link to the employer's ATS", () => {
    expect(formTarget(job({ via: "platform", ats: "indeed", kind: "platform" }))).toBeNull();
    expect(formTarget(job({ via: "platform", ats: "indeed", kind: "platform", direct_link: true, link_ats: "greenhouse" }))?.ats).toBe("greenhouse");
  });
});

import { closedPage } from "../engine/forms/adapters.js";
describe("closed postings", () => {
  it("recognizes what closed pages say (seen live 2026-12-11)", () => {
    expect(closedPage("https://learntastic.applytojob.com/apply/x", "Learntastic Hiring for this position has been put on hold at this time. Click here")).toBe(true);
    expect(closedPage("https://join.com/companies/x/1", 'This job is no longer available The job "App Tester" was archived or the deadline has passed.')).toBe(true);
    expect(closedPage("https://apply.workable.com/aretum/?not_found=true", "Aretum - Current Openings")).toBe(true);
    expect(closedPage("https://boards.greenhouse.io/acme/jobs/1", "The job you are looking for is no longer open.")).toBe(true);
  });
  it("leaves open postings alone", () => {
    expect(closedPage("https://jobs.ashbyhq.com/acme/1", "Senior QA Engineer. You will test our platform. Apply for this job")).toBe(false);
    expect(closedPage("https://jobs.lever.co/acme/1", "We closed our Series B and are hiring. This role is remote.")).toBe(false);
  });
});
describe("closed postings: missing pages", () => {
  it("more ways to say it", () => {
    expect(closedPage("https://acme.hiringthing.com/job/123456", "That listing is no longer valid.")).toBe(true);
    expect(closedPage("https://acme.csod.com/ux/ats/careersite/1/home/requisition/5512", "This job is not available.")).toBe(true);
  });
  it("sent back to the list of all jobs = gone; sign-in pages and the posting itself are not", () => {
    const asked = "https://inabia.applytojob.com/apply/jobs/details/a8Xk29LmQ1";
    expect(closedPage("https://inabia.applytojob.com/apply/jobs", "Current openings", asked)).toBe(true);
    expect(closedPage(asked, "QA Engineer Apply Now", asked)).toBe(false);
    expect(closedPage("https://inabia.applytojob.com/apply/a8Xk29LmQ1/QA", "QA Engineer", asked)).toBe(false);
    expect(closedPage("https://inabia.applytojob.com/apply/login", "Sign in", asked)).toBe(false);
    expect(closedPage("https://other.com/apply", "Jobs", asked)).toBe(false);
    expect(closedPage("https://learntastic.applytojob.com/apply/jobs", "Jobs", "https://learntastic.applytojob.com/apply/jobs/details/SALhyGOSjX")).toBe(true);
    expect(closedPage("https://acme.com/jobs/12345", "QA Engineer", "https://acme.com/jobs/12345/apply")).toBe(false);
  });
  it("Manatal 404 page", () => expect(closedPage("https://www.careers-page.com/24-mag/job/3W7999RV", "404 The page you requested was not found.")).toBe(true));
});

describe("adapterFor", () => {
  it("known systems keep their rules, unknown ones get the generic path", () => {
    expect(adapterFor("workday").needsAccount).toBe(true);
    expect(adapterFor("ashby").applyUrl("https://jobs.ashbyhq.com/a/1")).toBe("https://jobs.ashbyhq.com/a/1/application");
    expect(adapterFor("paylocity")).toMatchObject({ ats: "paylocity", needsAccount: false });
    expect(adapterFor("paylocity").applyUrl("https://x/y")).toBe("https://x/y");
  });
});
