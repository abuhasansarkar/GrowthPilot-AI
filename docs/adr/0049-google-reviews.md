# 0049 • Google reviews: ask everybody, answer by hand

Reviews decide whether a local business is called. Google removes reviews that were bought, rewarded or collected only from happy customers. Its [rules](https://support.google.com/contributionpolicy/answer/7400114) were read on 2027-01-01.

**Everybody with a finished job is on the list.** There is no question about satisfaction before the link. Somebody who wants no contact can be taken off. Nobody is asked twice, apart from one reminder after seven days.

**The owner sends the message.** The product opens the text in the phone or mail program of the owner. It sends no SMS, because that needs consent and a registration with the networks in the US. A text that offers a reward or asks for a good rating only is refused with the reason.

**Reviews of a connected profile are read, not kept.** The page asks Google each time it is opened. Only the answer of the owner, its time and the person who sent it are stored. Google's reviewer names never reach our database.

**Answers are drafts.** The product suggests a text from fixed patterns. It states no fact about the job. The owner reads, changes and sends it, and can remove it again. The record is written before the answer leaves, so a lost connection never hides a sent one.

**Numbers of the profile.** Calls, website visits, requests for directions and views come from the performance interface. The days that Google has not reported yet are named.

**The website check helps too.** It now looks for structured business details on the first page, and for the name of the area in a title, main heading or description.

## Consequences

- Migrations 0042 and 0044, the queue jobs `ask` and `google`.
- The review interface is version 4.9. Google shows a successor as an alpha version. All calls are in `packages/providers/business-profile.ts`, so a change stays in one file.
- Live use waits for Google's Basic API Access, which the owner applies for. Until then the same pages run on marked sample data, and only in local mode.
