// Generated from engine/mail/sort.ts and apps-script/sorter.js by scripts/build-mail-sorter.ts. Do not edit.
var DS = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // <stdin>
  var stdin_exports = {};
  __export(stdin_exports, {
    bulkSender: () => bulkSender,
    classify: () => classify,
    interviewText: () => interviewText,
    maybePersonal: () => maybePersonal,
    sharedSender: () => sharedSender
  });

  // engine/mail/sort.ts
  var INVITE = /\b((would|'d|we'd|i'd) (like|love) to (schedule|set up|invite|arrange|speak|chat|talk|connect|meet|move|interview)|(invite|selected|chosen) you (to|for) (an? )?interview|interview you\b|invit(e|ing) you (to|for)|are you (available|free)|(your|some|of your) availability|(what|which) (times?|days?) (work|works|are you)|(select|choose|pick|book|find|reserve) (a|your) (time|slot)|schedul(e|ing) (a|an|your|some|the) (time|call|interview|chat|conversation|meeting|phone|video|session|intro)|phone (screen|interview)|screening (call|interview)|video interview|on-?site interview|interview (invitation|request|confirmation|details|schedule)|(technical|online|skills?|coding|written|take[- ]home) (assessment|test|challenge|exercise|assignment)|take[- ]home|(complete|finish) (the|this|your|an?) (assessment|test|challenge|questionnaire)|next (step|round|stage) (is|will be|would be|in (the|our) (interview|hiring))|mov(e|ed|ing) (you )?(forward|on|ahead) (to|with your|with you|in (the|our))|proceed(ing)? to the next|advanc(e|ed|ing) (you )?to|shortlisted|(extend|make) you an offer|offer letter|(let (us|me) know|share|send|provide|confirm) (us |me )?(your|you're|some|a few)? ?(availability|available times|times that work)|arrange a (suitable |convenient )?(time|call)|still interested in|haven'?t heard back|tried to (reach|get in touch|contact)|get you on the schedule|reply to confirm|invite you to (complete|take|participate))\b|\b(calendly\.com|goodtime\.io|cal\.com\/|savvycal\.com|chilipiper\.com|youcanbook\.me|zcal\.co|calendar\.app\.google|modernloop\.io|hackerrank\.com|codility\.com|codesignal\.com|testgorilla\.com|coderpad\.io|karat\.(com|io)|hirevue\.com|app\.ashbyhq\.com\/[^\s]*schedul)/i;
  var CALENDAR = /^\s*((updated )?invitation|accepted|declined|proposed new time|new event)\s*:|invitation from google calendar|\.ics\b/i;
  var INTERVIEW_SUBJECT = /\b(interview|phone screen|screening call|next steps?|availability|assessment|schedule (a|some) time|still interested)\b/i;
  var REJECTION = /\b(not (to )?(move|moving|be moving) forward|(move|moving|moved|proceed|proceeding) forward with (other|another|(the )?candidates)|other candidates|(offered|filled|given) (the|this) (role|position|job) (to|with) (another|other|a different) (candidate|applicant)|(filled|gone) with another (candidate|applicant)|candidates whose (background|experience|qualifications|skills)|decided to pursue|not been selected|position has been filled|no longer under consideration|will not be (moving|proceeding)|won'?t be (moving|proceeding)|regret to inform|not (a|the right) (fit|match) at this time|unable to offer you)\b/i;
  var SOFT_NO = /\bunfortunately\b/i;
  var RECEIVED = /\b(thank(s| you) for (applying|your application|your interest|submitting)|application\b.{0,60}\b(has been|was|is) (received|submitted)|application (has been )?received|we('ve| have) received your application|we received your application)\b/i;
  var BULK = /@([\w-]+\.)*(deeplearning\.ai|himalayas\.app|aiapply\w*\.com|linkedin\.com|careerswift\.\w+|indeed\.com|glassdoor\.com|ziprecruiter\.com|medium\.com|substack\.com|dice\.com|monster\.com|wellfound\.com|jobright\.ai|simplify\.jobs)\b|\b(newsletter|digest|job alert|careerswift|contractjobs)\b/i;
  var PITCH = /\b((excellent|great|exciting|immediate|urgent|hot) (job )?opportunity|opportunity for the position|w-?2|c2c|open role|full ?time position|contract position|job opportunity|new opportunity|is shared with you|job (opening|requirement)|requirement for|immediate (need|hire)|urgent(ly)? hiring)\b|\|\|/i;
  var VERIFY = /\b(verify your (email|account)|verification code|confirm your (email|account)|one[- ]time (code|passcode)|activate your account)\b/i;
  var CONDITIONAL = /\b(if your (qualifications?|background|profile|experience|skills?|application|resume)|if (you are|you're) (selected|chosen|shortlisted|a (good |strong |potential )?(fit|match))|if (we|there is|there's|it is|it's)\b|should (you|your|we) (be|meet|match|qualif)|in the event|once (we|our)|after (we|our) (review|team)|(qualified|selected|shortlisted|successful) (candidates|applicants)|candidates (who|whose|that)|only (those|candidates|applicants)|typically|usually|our (interview|hiring) process)/i;
  var PITCH_BODY = /\b(job title|position|role|duration|location|client|rate|visa|work authorization|experience)\s*:|\b(w-?2|c2c|corp[- ]to[- ]corp|1099)\b|(share|send) (me )?(your|an) updated resume|\b(direct|implementation) client\b/gi;
  var AUTOMATED = /\b(no-?reply|do-?not-?reply|donotreply|notifications?|mailer|alerts?|updates?|news|info|support|hello|team|jobs|careers|talent|recruiting|hr)@/i;
  var LIST_FOOTER = /\bunsubscribe\b/i;
  var LIST_MARK = /\b(view (it |this (email |message )?)?in (your |a )?browser|(manage|update|change) (your )?(email |subscription |notification )?(preferences|settings|subscriptions)|email preferences|you('re| are) receiving this|you (received|are getting) this (email|message) because|sent to you because you (signed up|subscribed))\b/i;
  function bulkSender(from) {
    return BULK.test(from) || AUTOMATED.test(from);
  }
  function sharedSender(from) {
    return AUTOMATED.test(from) || /@([\w-]+\.)*(ashbyhq|greenhouse|lever|applytojob|myworkday|workday|icims|smartrecruiters|bamboohr|oracle|taleo|jobvite|workable|breezy|recruitee|rippling|paylocity|paycom|successfactors|ultipro|ukg|adp|pinpoint|teamtailor|gem)\.(com|io|co|email|hr)\b/i.test(from);
  }
  function classify(m) {
    m = { ...m, subject: m.subject.replace(/[\u2018\u2019\u02BC]/g, "'"), text: m.text.replace(/[\u2018\u2019\u02BC]/g, "'") };
    const t = `${m.subject}
${m.text.slice(0, 6e3)}`;
    if (CALENDAR.test(m.subject) && !BULK.test(m.from ?? "")) return "interview";
    const said = `${m.subject}
${m.text.slice(0, 6e3).split(/(?<=[.!?])\s+|\n{2,}/).filter((x) => !CONDITIONAL.test(x)).join("\n")}`;
    const invite = INVITE.test(said);
    if (VERIFY.test(t) && !invite) return "verification";
    if (BULK.test(m.from ?? "")) return "other";
    if (LIST_FOOTER.test(m.text) && LIST_MARK.test(m.text)) return "other";
    if (REJECTION.test(t)) return "rejection";
    const hers = /\b(your (application|candidacy)|you applied|you('ve| have) applied|your interest in)\b/i.test(t);
    if (!hers && (PITCH.test(m.subject) || (t.match(PITCH_BODY) ?? []).length >= 3)) return "other";
    if (invite) return "interview";
    if (SOFT_NO.test(t)) return "rejection";
    if (RECEIVED.test(t) && !/\binterview\b/i.test(m.subject)) return "received";
    if (INTERVIEW_SUBJECT.test(m.subject)) return "interview";
    if (/\binterview(s|ing|ed)?\b/i.test(said)) return "maybe";
    return "other";
  }
  function maybePersonal(m) {
    if (BULK.test(m.from) || AUTOMATED.test(m.from) || PITCH.test(m.subject)) return false;
    const t = `${m.subject}
${m.text.slice(0, 3e3)}`;
    return /^\s*re:/i.test(m.subject) || /\b(your (application|resume|candidacy|background|profile|experience)|you applied|the (position|role)|hiring (team|manager)|recruit(er|ing))\b/i.test(t);
  }
  function interviewText(m) {
    const snippet = m.text.replace(/\s+/g, " ").trim().slice(0, 400);
    const open = m.link ? `<${m.link}|:envelope_with_arrow: Open in Gmail to reply>` : "Open it in the application Gmail to reply.";
    return `:calendar: *${m.subject.replace(/[<>&]/g, "")}*${m.spam ? " _(this mail was in Spam)_" : ""}
From: ${m.from.replace(/[<>&]/g, "")}
> ${snippet.replace(/[<>&]/g, "")}
${open}`;
  }
  return __toCommonJS(stdin_exports);
})();

/* global DS, GmailApp, LockService, PropertiesService, ScriptApp, Session, UrlFetchApp */
/**
 * Daily Sync mail sorter: a Google Apps Script that lives in the application Gmail account itself, so it reads mail
 * without a password and costs no GitHub Actions minutes. Every 10 minutes it sorts new mail with the same rules as
 * engine/mail/sort.ts (bundled in front of this file as DS by scripts/build-mail-sorter.ts):
 *   - interview invitations and other next steps (a test, a time to pick, a follow-up from a person who invited her)
 *     go to Slack #interviews, are starred and get the label "Daily Sync/Mülakat"; one found in Spam is moved back
 *     to the inbox;
 *   - mail a person wrote about one of her applications that the rules cannot place goes to Slack marked "maybe";
 *   - rejections ("Daily Sync/Ret") and "we received your application" mail ("Daily Sync/Alındı") are labelled and
 *     taken out of the inbox (archived, never deleted: they stay under their label and in All Mail);
 *   - everything else, verification codes included (the cloud reads those from the inbox), is left alone.
 * Nothing is deleted or sent by mail. Mail that was already handled is remembered, so nothing is posted twice.
 */

var SETTINGS = {
  channel: "C0CRLUL8MA4", // Slack #interviews (profile/profile.yaml slack.interviews)
  label: "Daily Sync",
  everyMinutes: 10,
  archive: { rejection: true, received: true },
  firstLookDays: 3, // the first run looks this far back (covers the days GitHub could not check mail)
};

var LABELS = { interview: "Mülakat", maybe: "Bak", rejection: "Ret", received: "Alındı" };

/** Run once by hand: asks for permission, makes the labels, starts the 10-minute timer and sorts the first time. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SLACK_BOT_TOKEN")) throw new Error("Önce Proje Ayarları > Komut dosyası özellikleri altına SLACK_BOT_TOKEN ekle.");
  Object.keys(LABELS).forEach(function (k) { label_(k); });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sortMail") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("sortMail").timeBased().everyMinutes(SETTINGS.everyMinutes).create();
  return sortMail();
}

/** Stops the timer (the labels and the mail stay as they are). */
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sortMail") ScriptApp.deleteTrigger(t);
  });
}

function label_(kind) {
  var name = SETTINGS.label + "/" + LABELS[kind];
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function addr_(from) {
  var m = /[\w.+-]+@[\w.-]+/.exec(from || "");
  return m ? m[0].toLowerCase() : "";
}

function postSlack_(text) {
  var token = PropertiesService.getScriptProperties().getProperty("SLACK_BOT_TOKEN");
  var res = UrlFetchApp.fetch("https://slack.com/api/chat.postMessage", {
    method: "post",
    contentType: "application/json; charset=utf-8",
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify({ channel: SETTINGS.channel, text: text, unfurl_links: false, unfurl_media: false }),
    muteHttpExceptions: true,
  });
  var body = JSON.parse(res.getContentText() || "{}");
  if (!body.ok) throw new Error("Slack: " + (body.error || res.getResponseCode()));
}

/** The timer's job. Returns what it did per kind (also written to the run log). */
function sortMail() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { busy: 1 };
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var since = Number(props.getProperty("since") || now - SETTINGS.firstLookDays * 86400000);
    var seen = JSON.parse(props.getProperty("seen") || "[]");
    var seenSet = {};
    seen.forEach(function (id) { seenSet[id] = true; });
    var senders = JSON.parse(props.getProperty("senders") || "[]");
    var me = (Session.getActiveUser().getEmail() || "").toLowerCase();
    var interviewLabel = label_("interview");

    // a few minutes of overlap: mail is matched by id, so a mail seen twice is handled once
    var after = Math.floor((since - 15 * 60000) / 1000);
    var threads = GmailApp.search("{in:inbox in:spam} after:" + after, 0, 200);
    var items = [];
    threads.forEach(function (t) {
      var spam = t.isInSpam();
      t.getMessages().forEach(function (m) {
        if (seenSet[m.getId()] || m.getDate().getTime() < since - 15 * 60000) return;
        if (me && addr_(m.getFrom()) === me) return; // her own replies
        items.push({ t: t, m: m, spam: spam });
      });
    });
    items.sort(function (a, b) { return a.m.getDate() - b.m.getDate(); });

    var kinds = {};
    var newest = since;
    items.forEach(function (it) {
      var m = it.m, t = it.t;
      var mail = { from: m.getFrom(), subject: m.getSubject() || "", text: m.getPlainBody() || "", date: m.getDate(), thread: t.getId(), spam: it.spam, link: t.getPermalink() };
      var k = DS.classify(mail);
      var hadInvite = t.getLabels().some(function (l) { return l.getName() === interviewLabel.getName(); });
      // later mail in a conversation that held an invitation, or from a person who invited her: shown too
      if ((k === "other" || k === "received" || k === "maybe") && !it.spam && !DS.bulkSender(mail.from) && (hadInvite || senders.indexOf(addr_(mail.from)) >= 0)) k = "interview";
      // a person wrote about an application and the rules cannot tell what it is: shown, marked "maybe"
      if ((k === "maybe" || (k === "other" && DS.maybePersonal(mail))) && !it.spam && !DS.bulkSender(mail.from)) k = "maybe";
      else if (k === "maybe") k = "other";

      if (k === "interview") {
        postSlack_(DS.interviewText(mail));
        t.addLabel(interviewLabel);
        m.star();
        if (it.spam) t.moveToInbox();
        var a = addr_(mail.from);
        if (!it.spam && !DS.sharedSender(mail.from) && senders.indexOf(a) < 0) senders.push(a);
      } else if (k === "maybe") {
        postSlack_(":grey_question: _Belki önemli: bir kişi başvurunla ilgili yazmış, kurallar ne olduğunu çıkaramadı._\n" + DS.interviewText(mail));
        t.addLabel(label_("maybe"));
      } else if ((k === "rejection" || k === "received") && !it.spam) {
        t.addLabel(label_(k));
        // a conversation that held an invitation always stays in the inbox
        if (SETTINGS.archive[k] && !hadInvite && t.isInInbox()) t.moveToArchive();
      }
      kinds[k] = (kinds[k] || 0) + 1;
      seen.push(m.getId());
      newest = Math.max(newest, m.getDate().getTime());
      // saved after each mail: a later failure (Slack down) must not post this one again (a property holds at most
      // 9 KB, so only the last 300 ids are kept: far more than one 10-minute window brings)
      props.setProperties({ seen: JSON.stringify(seen.slice(-300)), senders: JSON.stringify(senders.slice(-100)), since: String(newest) });
    });
    if (!items.length) props.setProperty("since", String(Math.max(since, now - 15 * 60000)));
    console.log("mail " + JSON.stringify(kinds));
    return kinds;
  } finally {
    lock.releaseLock();
  }
}
