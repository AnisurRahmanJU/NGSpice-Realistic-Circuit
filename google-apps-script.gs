/**
 * Community form -> Google Group (direct send, no email app needed)
 * Deploy: Extensions > Apps Script (or script.google.com) > paste this > Deploy > New deployment
 *   Type: Web app | Execute as: Me | Who has access: Anyone
 * Then copy the Web app URL into APPS_SCRIPT_URL in community.html.
 *
 * Tip: deploy it from a Google account that is NOT a member of your groups. Then every message
 * arrives as "from a non-member" and lands in the group's Pending (moderation) queue for you to approve.
 */
var ALLOWED_GROUPS = [
  'ngspice-support@googlegroups.com',
  'ngspice-community@googlegroups.com'
  // announcements is read-only, so it is not listed
];

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.website) return out({ ok: true });                    // honeypot: pretend success to bots

    var to = String(d.to || '').trim().toLowerCase();
    if (ALLOWED_GROUPS.indexOf(to) < 0) return out({ ok: false, error: 'Unknown group address.' });

    var subject = String(d.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150);
    var message = String(d.message || '').trim().slice(0, 5000);
    var name = String(d.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
    var email = String(d.email || '').trim().slice(0, 120);
    if (!subject || !message || !name) return out({ ok: false, error: 'Please fill in all required fields.' });

    // simple throttle: at most one message every 10 seconds for the whole form
    var cache = CacheService.getScriptCache();
    if (cache.get('busy')) return out({ ok: false, error: 'Please wait a few seconds and try again.' });
    cache.put('busy', '1', 10);

    var validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    var body = message + '\n\n- ' + name + (validEmail ? ' <' + email + '>' : '') + '\n(sent from the website community page)';
    var opts = { to: to, subject: subject, body: body, name: name + ' (via website)' };
    if (validEmail) opts.replyTo = email;
    MailApp.sendEmail(opts);
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: 'Server error. Please try again later.' });
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
