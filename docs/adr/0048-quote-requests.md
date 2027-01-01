# 0048 • Quote requests stay with the business

Small service businesses lose jobs because nobody answers in time. The [plan](../CUSTOMER-NEEDS-PLAN.md) puts this first. Until now the product counted a form without keeping the answers. The owner approved storing names, telephone numbers and email addresses on 2027-01-01, together with privacy text and deletion.

**A form of our own.** Each workspace has one form with a random address, `/quote/KEY`. It works as a link, as a button or inside the customer's website through `quote-form.js`. It asks for a name, one way to answer, the service, the place and optionally a photo and "How did you find us?". The form of another tool keeps working and still stores no answers.

**The owner alone reads the answers.** Row security refuses every other role, also in the database. The alert on the phone and in the email names the service and the place, never a person.

**Reminders after an hour, a day and three days.** They end with the first step of the owner. An answer starts in the owner's own phone or mail program, so no message is sent in their name.

**Photos lose their place.** A photo is turned upright and written again, so the GPS position in the file is gone.

**Junk is sorted, not refused.** Hidden fields, the time since opening and links in the text decide. A person who was sorted wrongly can be moved back.

**Deletion.** Spam goes after 30 days. Contact details of somebody who did not become a customer go after 12 months, and the count stays. Erasing a customer also erases their requests.

## Consequences

- Migration 0041, the queue job `lead` and the page "Quote requests".
- A call or a visit can be added by hand, so the monthly page counts every customer and not only the form.
- The monthly page "Where customers came from" uses the answer of the customer first and the matching post second. It names the number behind each of its at most three suggestions.
