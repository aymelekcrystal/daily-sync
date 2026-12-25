import { describe, it, expect } from "vitest";
import { corrections } from "../engine/slack/review.js";
import { readFileSync } from "node:fs";
import { settleSummary, parsePool } from "../engine/tailor/pool.js";

const reply = (text: string) => corrections([{ ts: "2", user: "U1", text } as never], "U1", "1");

describe("review 5: thread replies and summary", () => {
  it("an answer that starts with a number range is not a correction of another question", () => {
    expect(reply("2-3 weeks").size).toBe(0);
    expect(reply("3.5 years").size).toBe(0);
    expect(reply("2: Yes").get(2)).toBe("Yes");
    expect(reply("4) Within 2 weeks").get(4)).toBe("Within 2 weeks");
    expect(reply("6. my typed answer").get(6)).toBe("my typed answer");
    expect(reply("3 - No").get(3)).toBe("No");
  });
  it("a summary that names a tool, a credential or a team she led falls back to her fixed one", () => {
    const pool = parsePool(readFileSync("profile/bullet_pool.yaml", "utf8"));
    const t = "QA Automation Engineer";
    const bad = [
      `${t} with 7+ years of experience building reliable automated test suites for web applications and services. Skilled in Cypress, Locust and Robot Framework for end to end and load testing across fast moving agile teams. Known for clear communication and steady delivery.`,
      `${t} with 7+ years of experience in test automation for web and services across several industries. Deep hands-on expertise in Golang and Rust microservices, plus Salesforce and SAP test automation at enterprise scale. Known for clear communication and careful work.`,
      `${t} with 7+ years of experience in test automation for web and services across several industries. Led a group of twelve testers across three continents and holds an ISTQB credential and a PMP. Known for clear communication and careful work.`,
    ];
    for (const b of bad) expect(settleSummary(pool, t, b)[1]).not.toBe("");
    const ok = `${t} with 7+ years of experience building reliable automated test suites for web applications and services. Works closely with developers and product owners to catch defects early and keep releases steady. Known for clear communication, careful test design and steady delivery in agile teams.`;
    expect(settleSummary(pool, t, ok)[1]).toBe("");
  });
});
