# 0056 • Positioning, budget by source and quarter review

The CMO desk was built before quote requests, Google reviews and customer emails existed, so it knew nothing about them. It also had no place for three parts of a marketing lead's work: why people choose the business, where the money goes, and what a quarter taught. The comparison with the usual duties of a CMO is in [CMO-DUTIES.md](../CMO-DUTIES.md).

**The desk listens to requests, reviews and emails.** `Evidence` has two new groups, `customers` and `plan`. Fourteen new rules follow the old ones: no advice without a record, a number behind each one, and nothing below a minimum of data. Waiting people come first, because no campaign brings a buyer closer. The thresholds are our own choice and no industry benchmark.

**Positioning is one sentence from five answers.** It follows the rule for ads: a number, price, award or guarantee needs an approved brand fact that contains it. Up to three approved facts serve as proof, and the desk says when one of them loses its approval. Editors can read the sentence in the writing assistant and cannot change it. A model gets it as an angle, never as a proven claim. The editorial check names a draft that does not say what sets the business apart.

**The budget follows the way people find the business.** Each request keeps what the person said, so cost and result meet in the same line without a tracking script. Imported ad costs take the place of a typed amount. Saved monthly figures are compared and never added. The result counts the people who asked in the month, so a month changes while they decide.

**A quarter is read again each time.** Only the three answers of the owner are stored: keep, stop and start. The numbers come from the records, so a later correction shows. Spend has three possible records of the same money. The first one with a number counts: monthly figures, the budget page, imported ads.

**Left out on purpose.** No comparison with other businesses, because the published shares of revenue come from companies with more than a billion dollars. No automatic change of a budget. No forecast.

Migration `0050_marketing_plan` adds `positions`, `budget_plans` and `quarter_reviews`. They belong to the owner. An editor may read `positions`.
