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
