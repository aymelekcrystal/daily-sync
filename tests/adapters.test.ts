import { describe, expect, it } from "vitest";
import { formTarget } from "../engine/forms/adapters.js";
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
