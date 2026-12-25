# 0017 - Local Threads posts

The owner accepted Google Business Profile locally and selected Threads next. Paid validation is pending. The simulator runs behind DEMO_ENABLED without Meta OAuth, provider requests or fees.

Threads is a planner channel. A missing count on an older brief means zero. The owner picks one of two fictional profiles before submission. The profile, text and tracked link are part of the approved snapshot, so another profile needs a new approval.

The tracked link stays in the text. Threads has a separate link field, but only for posts without an image. Keeping the link in the text gives both kinds of post the same approved wording.

A post can have 500 characters. Meta counts an emoji as its UTF-8 bytes and does not say how other characters count, so the app counts those as one each. Submission adds about 100 characters of tracking to the link. Studio includes them from the start, so a draft that fits in Studio still fits when it is submitted. When a long service name makes a generated draft too long, the opening line is left out.

Three posts per profile per day is a simulator rule. Meta allows 250.

A command such as "two Threads posts" now plans this channel. Before this phase the planner refused the word.

A live adapter needs more than this one. It creates a container, waits, then publishes it. Images must be at a public address, while Studio graphics are private. Tokens expire after 60 days and need refreshing.
